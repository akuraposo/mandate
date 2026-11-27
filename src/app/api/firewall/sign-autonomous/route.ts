import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computePayloadDigestHex,
  signPayloadDigest,
} from "@/lib/crypto/stamp";
import {
  AgentPlanResponseSchema,
  MandatePolicySchema,
} from "@/lib/policy/schemas";
import { verifyPlanIntegrity } from "@/lib/policy/verify-plan";
import type { ExecutionResult } from "@/types/mandate";

export const dynamic = "force-dynamic";

const SignAutonomousSchema = z.object({
  plan: AgentPlanResponseSchema,
  policy: MandatePolicySchema,
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SignAutonomousSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_SIGN_REQUEST",
          detail: parsed.error.issues[0]?.message ?? "Invalid plan or policy",
        },
        { status: 400 },
      );
    }

    const { plan, policy } = parsed.data;
    const nowIso = new Date().toISOString();

    const verified = await verifyPlanIntegrity(plan, policy, "autonomous");
    if (!verified.ok) {
      return NextResponse.json(
        { error: verified.error, detail: verified.detail },
        { status: verified.status },
      );
    }

    const { authoritativeLegs, evaluation, canonicalPayloads } = verified;
    const digestHex = computePayloadDigestHex(
      canonicalPayloads.map((p) => p.unsignedHex),
    );

    if (
      evaluation.lane === "RED_BLOCKED" ||
      evaluation.reasonCode === "MANDATE_FROZEN"
    ) {
      const blocked: ExecutionResult = {
        executionId: `exec_${randomUUID().slice(0, 12)}`,
        mode: "preview",
        status: "blocked",
        orderId: `BLOCKED-${plan.planId.slice(-8).toUpperCase()}`,
        totalUsdMoved: 0,
        legs: authoritativeLegs,
        evaluation,
        cryptoProof: {
          scheme: "SIGNATURE_SCHEME_TK_API_P256",
          signerRole: "NONE_BLOCKED",
          publicKeyHex: "",
          payloadDigestHex: digestHex,
          signatureDerHex: "0x00",
          stampHeaderB64Url: "BLOCKED",
          policyHash: evaluation.policyHash,
          timestamp: nowIso,
          verifiedByEnclave: false,
        },
        createdAt: nowIso,
      };
      return NextResponse.json(blocked);
    }

    if (evaluation.lane === "YELLOW_COSIGN") {
      return NextResponse.json(
        {
          error: "REQUIRES_HUMAN_WEBCRYPTO_COSIGN",
          detail:
            "Autonomous capped signer mathematically refuses orders above per-trade cap.",
        },
        { status: 403 },
      );
    }

    if (canonicalPayloads.length === 0) {
      return NextResponse.json(
        {
          error: "MISSING_UNSIGNED_PAYLOADS",
          detail: "Cannot sign an empty payload set.",
        },
        { status: 400 },
      );
    }

    const stamp = signPayloadDigest(digestHex);
    const totalUsdMoved = Number(
      authoritativeLegs.reduce((sum, l) => sum + l.amountUsd, 0).toFixed(2),
    );

    const result: ExecutionResult = {
      executionId: `exec_${randomUUID().slice(0, 12)}`,
      mode: "preview",
      status: "completed",
      orderId: `TM-AUTO-${randomUUID().slice(0, 8).toUpperCase()}`,
      totalUsdMoved,
      legs: authoritativeLegs,
      evaluation,
      cryptoProof: {
        scheme: "SIGNATURE_SCHEME_TK_API_P256",
        signerRole: "AUTONOMOUS_CAPPED_KEY",
        publicKeyHex: stamp.publicKeyUncompressedHex,
        payloadDigestHex: digestHex,
        signatureDerHex: stamp.signatureDerHex,
        stampHeaderB64Url: stamp.stampHeaderB64Url,
        policyHash: evaluation.policyHash,
        timestamp: nowIso,
        verifiedByEnclave: true,
      },
      createdAt: nowIso,
    };

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error: "AUTONOMOUS_SIGN_FAILED",
        detail: err instanceof Error ? err.message : "Signing failed",
      },
      { status: 500 },
    );
  }
}
