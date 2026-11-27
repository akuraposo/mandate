export type AssetTier = "stock" | "bluechip" | "blocked";

export type PolicyLane = "GREEN_AUTO" | "YELLOW_COSIGN" | "RED_BLOCKED";

export interface MandatePolicy {
  maxPerTradeUsd: number;       // Default: 25
  dailyCapUsd: number;          // Default: 100
  dailySpentUsd: number;        // Tracked spent today
  allowTokenizedStocks: boolean;// Default: true
  allowBlueChipCrypto: boolean; // Default: true (SOL, BTC, ETH, USDC)
  blockMemecoins: boolean;      // Default: true
  maxSlippageBps: number;       // Default: 150 (1.5%)
  frozen: boolean;              // Emergency Kill Switch
}

export interface CatalogAsset {
  assetId: string;
  symbol: string;
  name: string;
  assetClass: "stock" | "crypto";
  chain: string;
  tier: AssetTier;
  priceUsd?: number;
  change24hPct?: number;
}

export interface TradeLeg {
  symbol: string;
  assetId: string;
  assetName: string;
  assetClass: "stock" | "crypto";
  tier: AssetTier;
  side: "buy" | "sell";
  amountUsd: number;
  estimatedQty: number;
  unitPriceUsd: number;
  priceSource: "gateway_quote" | "defi_market_prices" | "reference";
  quoteExpiresAt: string; // ISO timestamp (~2 min TTL)
}

export interface RuleCheckResult {
  ruleId: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface PolicyEvaluation {
  lane: PolicyLane;
  allowed: boolean;
  reasonCode:
    | "APPROVED_AUTONOMOUS"
    | "REQUIRES_HUMAN_COSIGN"
    | "ASSET_CLASS_BLOCKED"
    | "DAILY_CAP_EXCEEDED"
    | "MANDATE_FROZEN"
    | "SLIPPAGE_EXCEEDED"
    | "INVALID_INTENT";
  summary: string;
  policyHash: string;
  checks: RuleCheckResult[];
}

export interface UnsignedPayload {
  payloadId: string;
  network: string;
  unsignedHex: string;
  humanSummary: string;
}

export interface AgentPlanResponse {
  planId: string;
  prompt: string;
  agentReasoning: string;
  parserMode: "llm" | "deterministic";
  totalUsd: number;
  legs: TradeLeg[];
  evaluation: PolicyEvaluation;
  unsignedPayloads: UnsignedPayload[];
  quoteExpiresAt: string;
  isolationNotice: string; // Explicit proof that /api/agent/plan has zero signer key access
}

export interface CryptographicProof {
  scheme: "SIGNATURE_SCHEME_TK_API_P256";
  signerRole: "AUTONOMOUS_CAPPED_KEY" | "HUMAN_WEBCRYPTO_KEY" | "NONE_BLOCKED";
  publicKeyHex: string;
  payloadDigestHex: string;
  rawPayload?: string;       // Present on Live Mainnet trades where Turnkey signs raw UTF-8 payload once
  signatureDerHex: string;   // "0x00" when RED_BLOCKED
  stampHeaderB64Url: string; // Real Turnkey X-Stamp base64url JSON or "BLOCKED"
  policyHash: string;
  timestamp: string;
  verifiedByEnclave: boolean;
}

export interface ExecutionResult {
  executionId: string;
  mode: "preview" | "live";
  status: "completed" | "blocked" | "frozen" | "pending";
  orderId: string;
  totalUsdMoved: number;
  legs: TradeLeg[];
  evaluation: PolicyEvaluation;
  cryptoProof: CryptographicProof;
  solscanUrl?: string;
  createdAt: string;
}

export interface MainnetProofRecord {
  status: "verified_live" | "ready_for_live_funding";
  orderId: string;
  txHash: string;
  solscanUrl: string;
  assetSymbol: string;
  amountUsd: number;
  filledQty: string;
  network: string;
  timestamp: string;
  signerPublicKeyHex: string;
  stampHeaderSample: string;
  notes: string;
}
