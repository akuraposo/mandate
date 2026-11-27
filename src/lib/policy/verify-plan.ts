import { resolveCatalogAsset } from "@/lib/gateway/public-market";
import { evaluateMandate } from "@/lib/policy/firewall";
import { buildDeterministicUnsignedPayloads } from "@/lib/policy/payloads";
import {
  AUTONOMOUS_HARD_CAP_USD,
  DAILY_HARD_CAP_USD,
  isServerFrozen,
  validateQuoteWindow,
} from "@/lib/policy/server-state";
import type {
  AgentPlanResponse,
  MandatePolicy,
  PolicyEvaluation,
  TradeLeg,
  UnsignedPayload,
} from "@/types/mandate";

export function clampServerPolicy(
  policy: MandatePolicy,
  laneMode: "autonomous" | "cosign",
): MandatePolicy {
  return {
    ...policy,
    frozen: policy.frozen || isServerFrozen(),
    blockMemecoins: true, // Server-enforced invariant: Tier 3 memecoins can never be unlocked via tampered policy
    dailyCapUsd: Math.min(policy.dailyCapUsd, DAILY_HARD_CAP_USD),
    maxPerTradeUsd:
      laneMode === "autonomous"
        ? Math.min(policy.maxPerTradeUsd, AUTONOMOUS_HARD_CAP_USD)
        : Math.min(policy.maxPerTradeUsd, DAILY_HARD_CAP_USD),
  };
}

export type VerifyPlanOutcome =
  | {
      ok: true;
      authoritativeLegs: TradeLeg[];
      authoritativePolicy: MandatePolicy;
      evaluation: PolicyEvaluation;
      canonicalPayloads: UnsignedPayload[];
    }
  | {
      ok: false;
      status: 400 | 403;
      error: string;
      detail: string;
    };

/**
 * Authoritatively re-verifies legs against the Gateway catalog, re-runs
 * deterministic policy checks under server hard ceilings, validates quote TTL,
 * and checks unsignedPayloads integrity against canonical legs.
 */
export async function verifyPlanIntegrity(
  plan: AgentPlanResponse,
  clientPolicy: MandatePolicy,
  laneMode: "autonomous" | "cosign",
): Promise<VerifyPlanOutcome> {
  const authoritativePolicy = clampServerPolicy(clientPolicy, laneMode);

  // Re-resolve every leg against the authoritative catalog & tier classifier
  const authoritativeLegs: TradeLeg[] = await Promise.all(
    plan.legs.map(async (leg) => {
      const { catalog } = await resolveCatalogAsset(leg.symbol);
      return {
        ...leg,
        symbol: catalog.symbol,
        assetName: catalog.name,
        assetClass: catalog.assetClass,
        tier: catalog.tier,
      };
    }),
  );

  // Check assetId tampering (after resolving catalog)
  for (let i = 0; i < plan.legs.length; i++) {
    const clientLeg = plan.legs[i];
    const { catalog } = await resolveCatalogAsset(clientLeg.symbol);
    if (clientLeg.assetId !== catalog.assetId) {
      return {
        ok: false,
        status: 403,
        error: "CATALOG_ASSET_MISMATCH",
        detail: `Leg ${clientLeg.symbol} assetId does not match authoritative True Markets catalog.`,
      };
    }
    const legQuoteCheck = validateQuoteWindow(clientLeg.quoteExpiresAt);
    if (!legQuoteCheck.valid) {
      return {
        ok: false,
        status: 403,
        error: "INVALID_QUOTE_WINDOW",
        detail: legQuoteCheck.reason ?? "Invalid leg quoteExpiresAt.",
      };
    }
  }

  const planQuoteCheck = validateQuoteWindow(plan.quoteExpiresAt);
  if (!planQuoteCheck.valid) {
    return {
      ok: false,
      status: 403,
      error: "INVALID_QUOTE_WINDOW",
      detail: planQuoteCheck.reason ?? "Invalid plan quoteExpiresAt.",
    };
  }

  const evaluation = evaluateMandate(authoritativeLegs, authoritativePolicy, {
    quoteExpiresAt: plan.quoteExpiresAt,
  });

  // If the trade is allowed (Green or Yellow), verify unsignedPayloads were not swapped
  const canonicalPayloads = buildDeterministicUnsignedPayloads(
    plan.planId,
    authoritativeLegs,
    plan.quoteExpiresAt,
  );

  if (evaluation.lane !== "RED_BLOCKED") {
    if (plan.unsignedPayloads.length !== canonicalPayloads.length) {
      return {
        ok: false,
        status: 403,
        error: "PAYLOAD_INTEGRITY_VIOLATION",
        detail:
          "Unsigned payload count does not match canonical trade legs.",
      };
    }
    for (let i = 0; i < canonicalPayloads.length; i++) {
      const provided = plan.unsignedPayloads[i];
      const expected = canonicalPayloads[i];
      if (
        provided.unsignedHex !== expected.unsignedHex ||
        provided.payloadId !== expected.payloadId ||
        provided.network !== expected.network
      ) {
        return {
          ok: false,
          status: 403,
          error: "PAYLOAD_INTEGRITY_VIOLATION",
          detail:
            "Unsigned payload bytes were altered and do not match canonical trade legs.",
        };
      }
    }
  }

  return {
    ok: true,
    authoritativeLegs,
    authoritativePolicy,
    evaluation,
    canonicalPayloads,
  };
}
