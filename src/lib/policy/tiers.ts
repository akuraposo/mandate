import type { AssetTier } from "@/types/mandate";

export const CURATED_SYMBOLS = [
  "NVDAX",
  "AAPLX",
  "SPYX",
  "TSLAX",
  "MSFTX",
  "SOL",
  "BTC",
  "ETH",
  "USDC",
] as const;

/** Tier 2: Explicit Blue-Chip Crypto Allowlist */
export const BLUECHIP_CRYPTO_ALLOWLIST = new Set<string>([
  "SOL",
  "BTC",
  "ETH",
  "USDC",
]);

/** Tier 3: Explicit Memecoin / High-Risk Speculative Denylist */
export const MEMECOIN_DENYLIST = new Set<string>([
  "WIF",
  "BONK",
  "PEPE",
  "DOGE",
  "TRUMP",
  "FARTCOIN",
  "PENGU",
  "POPCAT",
  "MEW",
  "MOODENG",
  "GOAT",
  "PNUT",
  "AI16Z",
  "BOME",
  "SHIB",
  "FLOKI",
  "SPX",
  "USELESS",
  "MELANIA",
  "DOGWIFHAT",
]);

/** Natural-language ticker/company aliases → canonical Gateway symbols */
export const SYMBOL_ALIASES: Record<string, string> = {
  NVDA: "NVDAX",
  NVIDIA: "NVDAX",
  AAPL: "AAPLX",
  APPLE: "AAPLX",
  SPY: "SPYX",
  SP500: "SPYX",
  "S&P500": "SPYX",
  "S&P": "SPYX",
  TSLA: "TSLAX",
  TESLA: "TSLAX",
  MSFT: "MSFTX",
  MICROSOFT: "MSFTX",
  GOOG: "GOOGLX",
  GOOGL: "GOOGLX",
  ALPHABET: "GOOGLX",
  GOOGLE: "GOOGLX",
  AMZN: "AMZNX",
  AMAZON: "AMZNX",
  META: "METAX",
  QQQ: "QQQX",
  NASDAQ: "QQQX",
  COIN: "COINX",
  COINBASE: "COINX",
  NFLX: "NFLXX",
  NETFLIX: "NFLXX",
  AMD: "AMDX",
  PLTR: "PLTRX",
  PALANTIR: "PLTRX",
  AVGO: "AVGOX",
  BROADCOM: "AVGOX",
  CRCL: "CRCLX",
  CIRCLE: "CRCLX",
  HOOD: "HOODX",
  ROBINHOOD: "HOODX",
  MSTR: "MSTRX",
  MICROSTRATEGY: "MSTRX",
  JPM: "JPMX",
  JPMORGAN: "JPMX",
  GLD: "GLDX",
  GOLD: "GLDX",
  SOLANA: "SOL",
  BITCOIN: "BTC",
  ETHEREUM: "ETH",
  ETHER: "ETH",
  DOGWIFHAT: "WIF",
  DOGECOIN: "DOGE",
};

export function normalizeSymbolInput(raw: string): string {
  const upper = raw.trim().toUpperCase().replace(/^\$/, "");
  return SYMBOL_ALIASES[upper] ?? upper;
}

/**
 * Deterministic Tiered Asset Policy Classifier:
 * - Tier 1 ("stock"): Tokenized U.S. Stocks & ETFs (asset_class === "stock")
 * - Tier 2 ("bluechip"): Explicit Blue-Chip Crypto allowlist (SOL, BTC, ETH, USDC)
 * - Tier 3 ("blocked"): Memecoins, unlisted, or any speculative crypto outside Tiers 1–2
 */
export function classifyAssetTier(
  symbol: string,
  assetClass?: "stock" | "crypto",
): AssetTier {
  const sym = normalizeSymbolInput(symbol);

  if (MEMECOIN_DENYLIST.has(sym)) {
    return "blocked";
  }
  if (BLUECHIP_CRYPTO_ALLOWLIST.has(sym)) {
    return "bluechip";
  }
  if (assetClass === "stock") {
    return "stock";
  }
  // Known xStock / tokenized equity suffix heuristic when offline/unlisted
  if (sym.endsWith("X") && sym.length >= 4 && sym !== "SPX") {
    return "stock";
  }
  return "blocked";
}
