import { createHash } from "node:crypto";
import {
  isServerFrozen,
  validateQuoteWindow,
} from "@/lib/policy/server-state";
import { classifyAssetTier } from "@/lib/policy/tiers";
import type {
  MandatePolicy,
  PolicyEvaluation,
  PolicyLane,
  RuleCheckResult,
  TradeLeg,
} from "@/types/mandate";

export function computePolicyHash(policy: MandatePolicy): string {
  const canonical = JSON.stringify({
    allowBlueChipCrypto: policy.allowBlueChipCrypto,
    allowTokenizedStocks: policy.allowTokenizedStocks,
    blockMemecoins: policy.blockMemecoins,
    dailyCapUsd: policy.dailyCapUsd,
    dailySpentUsd: policy.dailySpentUsd,
    frozen: policy.frozen,
    maxPerTradeUsd: policy.maxPerTradeUsd,
    maxSlippageBps: policy.maxSlippageBps,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export interface EvaluateMandateOptions {
  quoteExpiresAt?: string;
  estimatedSlippageBps?: number;
}

/**
 * Deterministic Policy Firewall Engine.
 * Re-evaluated server-side on every planning, autonomous signing, and co-signed execution call.
 */
export function evaluateMandate(
  legs: TradeLeg[],
  policy: MandatePolicy,
  options?: EvaluateMandateOptions,
): PolicyEvaluation {
  const policyHash = computePolicyHash(policy);
  const validLegs =
    Array.isArray(legs) &&
    legs.length > 0 &&
    legs.every((l) => Number.isFinite(l.amountUsd) && l.amountUsd > 0);

  const totalUsd = validLegs
    ? Number(legs.reduce((sum, l) => sum + l.amountUsd, 0).toFixed(2))
    : 0;

  // Re-derive authoritative tier from symbol + assetClass so client cannot spoof tier
  const normalizedLegs = (legs ?? []).map((leg) => ({
    ...leg,
    tier: classifyAssetTier(leg.symbol, leg.assetClass),
  }));

  const blockedReasons: string[] = [];
  for (const leg of normalizedLegs) {
    if (leg.tier === "blocked" && policy.blockMemecoins) {
      blockedReasons.push(`${leg.symbol} (Tier 3 Memecoin/Speculative blocked)`);
    } else if (leg.tier === "stock" && !policy.allowTokenizedStocks) {
      blockedReasons.push(`${leg.symbol} (Tokenized stocks disabled in mandate)`);
    } else if (leg.tier === "bluechip" && !policy.allowBlueChipCrypto) {
      blockedReasons.push(`${leg.symbol} (Blue-chip crypto disabled in mandate)`);
    }
  }

  const assetCheckPassed = validLegs && blockedReasons.length === 0;
  const assetSummary =
    blockedReasons.length > 0
      ? blockedReasons.join("; ")
      : validLegs
        ? normalizedLegs
            .map(
              (l) =>
                `${l.symbol} (${l.tier === "stock" ? "Tier 1 Stock" : l.tier === "bluechip" ? "Tier 2 Blue-Chip" : "Tier 3"})`,
            )
            .join(", ")
        : "No valid trade legs resolved";

  const estSlippageBps = options?.estimatedSlippageBps ?? 35;
  const quoteCheck = options?.quoteExpiresAt
    ? validateQuoteWindow(options.quoteExpiresAt)
    : { valid: true };
  const quoteFresh = quoteCheck.valid;
  const slippagePassed = estSlippageBps <= policy.maxSlippageBps && quoteFresh;

  const projectedDaily = Number((policy.dailySpentUsd + totalUsd).toFixed(2));
  const dailyCapPassed = validLegs && projectedDaily <= policy.dailyCapUsd;
  const perTradeCapPassed = validLegs && totalUsd <= policy.maxPerTradeUsd;
  const killSwitchPassed = !policy.frozen && !isServerFrozen();

  const checks: RuleCheckResult[] = [
    {
      ruleId: "kill_switch",
      label: "Emergency Kill Switch",
      passed: killSwitchPassed,
      detail: killSwitchPassed
        ? "Mandate active (not frozen)"
        : "FROZEN — autonomous & co-sign signing halted",
    },
    {
      ruleId: "asset_tier",
      label: "Tiered Asset Policy",
      passed: assetCheckPassed,
      detail: assetSummary,
    },
    {
      ruleId: "per_trade_cap",
      label: "Per-Trade Autonomous Cap",
      passed: perTradeCapPassed,
      detail: validLegs
        ? perTradeCapPassed
          ? `$${totalUsd.toFixed(2)} ≤ $${policy.maxPerTradeUsd.toFixed(2)} autonomous cap`
          : `$${totalUsd.toFixed(2)} > $${policy.maxPerTradeUsd.toFixed(2)} cap — requires Human WebCrypto P-256 Co-Sign`
        : "Invalid order notional",
    },
    {
      ruleId: "daily_cap",
      label: "Daily Spending Cap",
      passed: dailyCapPassed,
      detail: validLegs
        ? dailyCapPassed
          ? `$${projectedDaily.toFixed(2)} projected ($${policy.dailySpentUsd.toFixed(2)} + $${totalUsd.toFixed(2)}) ≤ $${policy.dailyCapUsd.toFixed(2)}`
          : `$${projectedDaily.toFixed(2)} projected exceeds $${policy.dailyCapUsd.toFixed(2)} daily cap`
        : "Invalid order notional",
    },
    {
      ruleId: "slippage_guard",
      label: "Slippage & Quote Guard",
      passed: slippagePassed,
      detail: !quoteFresh
        ? (quoteCheck.reason ?? "Quote TTL expired (>2m) — re-quote required")
        : `${estSlippageBps} bps est. ≤ ${policy.maxSlippageBps} bps max · Quote fresh`,
    },
  ];

  let lane: PolicyLane;
  let allowed: boolean;
  let reasonCode: PolicyEvaluation["reasonCode"];
  let summary: string;
  let keyIsolationDetail: string;

  if (!killSwitchPassed) {
    lane = "RED_BLOCKED";
    allowed = false;
    reasonCode = "MANDATE_FROZEN";
    summary = "Mandate is frozen by Emergency Kill Switch. All signing is halted.";
    keyIsolationDetail = "Zero signing authority — payload rejected before stamp()";
  } else if (!validLegs) {
    lane = "RED_BLOCKED";
    allowed = false;
    reasonCode = "INVALID_INTENT";
    summary = "Could not resolve valid asset legs or positive USD amount.";
    keyIsolationDetail = "Zero signing authority — payload rejected before stamp()";
  } else if (!assetCheckPassed) {
    lane = "RED_BLOCKED";
    allowed = false;
    reasonCode = "ASSET_CLASS_BLOCKED";
    summary = `Firewall hard-blocked forbidden asset class: ${blockedReasons.join("; ")}`;
    keyIsolationDetail = "Zero signing authority — payload rejected before stamp()";
  } else if (!slippagePassed) {
    lane = "RED_BLOCKED";
    allowed = false;
    reasonCode = "SLIPPAGE_EXCEEDED";
    summary = !quoteFresh
      ? "Gateway quote expired (2m TTL). Refresh quote before signing."
      : `Estimated slippage (${estSlippageBps} bps) exceeds ${policy.maxSlippageBps} bps cap.`;
    keyIsolationDetail = "Zero signing authority — payload rejected before stamp()";
  } else if (!dailyCapPassed) {
    lane = "RED_BLOCKED";
    allowed = false;
    reasonCode = "DAILY_CAP_EXCEEDED";
    summary = `Order ($${totalUsd.toFixed(2)}) pushes daily spend to $${projectedDaily.toFixed(2)}, exceeding $${policy.dailyCapUsd.toFixed(2)} daily cap.`;
    keyIsolationDetail = "Zero signing authority — payload rejected before stamp()";
  } else if (!perTradeCapPassed) {
    lane = "YELLOW_COSIGN";
    allowed = false;
    reasonCode = "REQUIRES_HUMAN_COSIGN";
    summary = `$${totalUsd.toFixed(2)} exceeds $${policy.maxPerTradeUsd.toFixed(2)} autonomous cap. Escalated to Browser WebCrypto P-256 Co-Sign.`;
    keyIsolationDetail = `Human browser WebCrypto P-256 co-signature required (> $${policy.maxPerTradeUsd.toFixed(0)})`;
  } else {
    lane = "GREEN_AUTO";
    allowed = true;
    reasonCode = "APPROVED_AUTONOMOUS";
    summary = `All 6 firewall checks passed ($${totalUsd.toFixed(2)} ≤ $${policy.maxPerTradeUsd.toFixed(2)} cap). Approved for autonomous P-256 stamp.`;
    keyIsolationDetail = `Autonomous capped P-256 key authorized (≤ $${policy.maxPerTradeUsd.toFixed(0)}) + True Markets enclave co-sign`;
  }

  checks.push({
    ruleId: "key_isolation",
    label: "2-of-2 Key Isolation",
    passed: lane !== "RED_BLOCKED",
    detail: keyIsolationDetail,
  });

  return {
    lane,
    allowed,
    reasonCode,
    summary,
    policyHash,
    checks,
  };
}
