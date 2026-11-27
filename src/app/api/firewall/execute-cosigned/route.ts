import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildTurnkeyStampFromDer,
  compressedToUncompressedHex,
  computePayloadDigestHex,
  verifyDerSignature,
} from "@/lib/crypto/stamp";
import {
  AgentPlanResponseSchema,
  MandatePolicySchema,
} from "@/lib/policy/schemas";
import { verifyPlanIntegrity } from "@/lib/policy/verify-plan";
import type { ExecutionResult } from "@/types/mandate";

export const dynamic = "force-dynamic";

const ExecuteCosignedSchema = z.object({
  plan: AgentPlanResponseSchema,
  policy: MandatePolicySchema,
  humanPublicKeyHex: z.string().min(66).max(134),
  humanSignatureDerHex: z.string().min(16).max(200),
  payloadDigestHex: z.string().min(64).max(66),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ExecuteCosignedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_COSIGN_REQUEST",
          detail: parsed.error.issues[0]?.message ?? "Malformed co-sign payload",
        },
        { status: 400 },
      );
    }

    const {
      plan,
      policy,
      humanPublicKeyHex,
      humanSignatureDerHex,
      payloadDigestHex,
    } = parsed.data;
    const nowIso = new Date().toISOString();

    const verified = await verifyPlanIntegrity(plan, policy, "cosign");
    if (!verified.ok) {
      return NextResponse.json(
        { error: verified.error, detail: verified.detail },
        { status: verified.status },
      );
    }

    const { authoritativeLegs, evaluation, canonicalPayloads } = verified;

    if (evaluation.lane === "RED_BLOCKED") {
      return NextResponse.json(
        {
          error: evaluation.reasonCode,
          detail: evaluation.summary,
        },
        { status: 403 },
      );
    }

    if (canonicalPayloads.length === 0) {
      return NextResponse.json(
        {
          error: "MISSING_UNSIGNED_PAYLOADS",
          detail: "No unsigned payloads to co-sign.",
        },
        { status: 400 },
      );
    }

    const expectedDigest = computePayloadDigestHex(
      canonicalPayloads.map((p) => p.unsignedHex),
    );
    const providedDigest = payloadDigestHex.trim().replace(/^0x/i, "").toLowerCase();
    if (providedDigest !== expectedDigest) {
      return NextResponse.json(
        {
          error: "PAYLOAD_DIGEST_MISMATCH",
          detail: "Provided payloadDigestHex does not match unsigned payloads.",
        },
        { status: 400 },
      );
    }

    const valid = verifyDerSignature(
      humanPublicKeyHex,
      expectedDigest,
      humanSignatureDerHex,
    );
    if (!valid) {
      return NextResponse.json(
        {
          error: "INVALID_WEBCRYPTO_SIGNATURE",
          detail:
            "Server-side node:crypto P-256 ECDSA verification rejected the browser co-signature.",
        },
        { status: 401 },
      );
    }

    const cleanSigHex = humanSignatureDerHex.trim().replace(/^0x/i, "").toLowerCase();
    const normalizedPubHex = compressedToUncompressedHex(humanPublicKeyHex);
    const stampHeaderB64Url = buildTurnkeyStampFromDer(
      normalizedPubHex,
      cleanSigHex,
    );

    const totalUsdMoved = Number(
      authoritativeLegs.reduce((sum, l) => sum + l.amountUsd, 0).toFixed(2),
    );

    const result: ExecutionResult = {
      executionId: `exec_${randomUUID().slice(0, 12)}`,
      mode: "preview",
      status: "completed",
      orderId: `TM-COSIGN-${randomUUID().slice(0, 8).toUpperCase()}`,
      totalUsdMoved,
      legs: authoritativeLegs,
      evaluation,
      cryptoProof: {
        scheme: "SIGNATURE_SCHEME_TK_API_P256",
        signerRole: "HUMAN_WEBCRYPTO_KEY",
        publicKeyHex: normalizedPubHex,
        payloadDigestHex: expectedDigest,
        signatureDerHex: cleanSigHex,
        stampHeaderB64Url,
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
        error: "COSIGN_EXECUTION_FAILED",
        detail: err instanceof Error ? err.message : "Co-signed execution failed",
      },
      { status: 500 },
    );
  }
}
