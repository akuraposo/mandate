import { z } from "zod";

export const MandatePolicySchema = z.object({
  maxPerTradeUsd: z.number().finite().min(1).max(10000),
  dailyCapUsd: z.number().finite().min(1).max(100000),
  dailySpentUsd: z.number().finite().min(0).max(100000),
  allowTokenizedStocks: z.boolean(),
  allowBlueChipCrypto: z.boolean(),
  blockMemecoins: z.boolean(),
  maxSlippageBps: z.number().finite().min(1).max(5000),
  frozen: z.boolean(),
});

export const TradeLegSchema = z.object({
  symbol: z.string().min(1),
  assetId: z.string().min(1),
  assetName: z.string().min(1),
  assetClass: z.enum(["stock", "crypto"]),
  tier: z.enum(["stock", "bluechip", "blocked"]),
  side: z.enum(["buy", "sell"]),
  amountUsd: z.number().finite().positive(),
  estimatedQty: z.number().finite().nonnegative(),
  unitPriceUsd: z.number().finite().positive(),
  priceSource: z.enum(["gateway_quote", "defi_market_prices", "reference"]),
  quoteExpiresAt: z.string().min(1),
});

export const UnsignedPayloadSchema = z.object({
  payloadId: z.string().min(1),
  network: z.string().min(1),
  unsignedHex: z.string().min(1),
  humanSummary: z.string().min(1),
});

export const PolicyEvaluationSchema = z.object({
  lane: z.enum(["GREEN_AUTO", "YELLOW_COSIGN", "RED_BLOCKED"]),
  allowed: z.boolean(),
  reasonCode: z.enum([
    "APPROVED_AUTONOMOUS",
    "REQUIRES_HUMAN_COSIGN",
    "ASSET_CLASS_BLOCKED",
    "DAILY_CAP_EXCEEDED",
    "MANDATE_FROZEN",
    "SLIPPAGE_EXCEEDED",
    "INVALID_INTENT",
  ]),
  summary: z.string(),
  policyHash: z.string(),
  checks: z.array(
    z.object({
      ruleId: z.string(),
      label: z.string(),
      passed: z.boolean(),
      detail: z.string(),
    }),
  ),
});

export const AgentPlanResponseSchema = z.object({
  planId: z.string().min(1),
  prompt: z.string(),
  agentReasoning: z.string(),
  parserMode: z.enum(["llm", "deterministic"]),
  totalUsd: z.number().finite().nonnegative(),
  legs: z.array(TradeLegSchema),
  evaluation: PolicyEvaluationSchema,
  unsignedPayloads: z.array(UnsignedPayloadSchema),
  quoteExpiresAt: z.string(),
  isolationNotice: z.string(),
});
