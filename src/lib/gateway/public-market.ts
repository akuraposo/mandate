import {
  CURATED_SYMBOLS,
  classifyAssetTier,
  normalizeSymbolInput,
} from "@/lib/policy/tiers";
import type { CatalogAsset } from "@/types/mandate";

export const TM_BASE_URL = (
  process.env.TM_API_BASE_URL?.trim() || "https://api.truemarkets.co"
).replace(/\/+$/, "");

const CATALOG_TTL_MS = 5 * 60 * 1000;
const PRICE_TTL_MS = 30 * 1000;

export interface RawGatewayAsset {
  id: string;
  symbol: string;
  name: string;
  chain: string | null;
  venue: "defi" | "cefi";
  type: string;
  asset_class: "stock" | "crypto";
  decimals?: number;
  tradeable?: boolean;
  stable?: boolean;
  issuer?: string;
  address?: string | null;
}

interface CatalogCache {
  fetchedAt: number;
  totalCount: number;
  assets: RawGatewayAsset[];
}

interface PricePoint {
  priceUsd: number;
  change24hPct?: number;
  fetchedAt: number;
}

let catalogCache: CatalogCache | null = null;
const priceCache = new Map<string, PricePoint>();

const FALLBACK_ASSETS: RawGatewayAsset[] = [
  {
    id: "796851ff-07d0-47f1-9f41-ce4336b468a3",
    symbol: "NVDAX",
    name: "NVIDIA",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "stock",
    tradeable: true,
    issuer: "xstocks",
  },
  {
    id: "e675876b-3d60-47d4-b425-8e4cbcf362db",
    symbol: "AAPLX",
    name: "Apple",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "stock",
    tradeable: true,
    issuer: "xstocks",
  },
  {
    id: "0016331d-4c93-4dcd-87d5-12e0ff36f931",
    symbol: "SPYX",
    name: "SP500",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "stock",
    tradeable: true,
    issuer: "xstocks",
  },
  {
    id: "f6a7fb6a-db4b-488f-926f-51ca8a3d27e0",
    symbol: "TSLAX",
    name: "Tesla",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "stock",
    tradeable: true,
    issuer: "xstocks",
  },
  {
    id: "87502b7c-fc1a-4e76-aaad-f953b9a9e703",
    symbol: "MSFTX",
    name: "Microsoft",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "stock",
    tradeable: true,
    issuer: "xstocks",
  },
  {
    id: "495e07ac-fa3e-4179-85b7-b1e8cece3dc4",
    symbol: "SOL",
    name: "Solana",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: true,
  },
  {
    id: "6320fa4f-25eb-4a52-b7f4-529bc18d1d1a",
    symbol: "BTC",
    name: "Bitcoin",
    chain: "hypercore-spot",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: true,
  },
  {
    id: "28e9d809-26ec-4269-ba55-b1cd1e052cd8",
    symbol: "ETH",
    name: "Ethereum",
    chain: "base",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: true,
  },
  {
    id: "ef4f2f65-e74a-4aa8-8581-4327c377c9bc",
    symbol: "USDC",
    name: "USD Coin",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: false,
    stable: true,
  },
  {
    id: "29759872-80da-4321-b574-dee5a21fc364",
    symbol: "WIF",
    name: "Dogwifhat",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: true,
  },
  {
    id: "1e1b3259-fb5a-4072-8cd1-2f477db324e9",
    symbol: "BONK",
    name: "Bonk",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: true,
  },
  {
    id: "c1926932-6109-4f1a-bb31-9b801d404c83",
    symbol: "TRUMP",
    name: "Official Trump",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: true,
  },
  {
    id: "0847a408-f70f-4d44-81ea-24b91eaa218d",
    symbol: "FARTCOIN",
    name: "Fartcoin",
    chain: "solana",
    venue: "defi",
    type: "spot",
    asset_class: "crypto",
    tradeable: true,
  },
];

const REFERENCE_PRICES: Record<string, number> = {
  NVDAX: 155.0,
  AAPLX: 359.5,
  SPYX: 733.0,
  TSLAX: 386.3,
  MSFTX: 505.3,
  GOOGLX: 195.0,
  AMZNX: 210.0,
  METAX: 590.0,
  QQQX: 520.0,
  COINX: 250.0,
  AMDX: 140.0,
  PLTRX: 85.0,
  SOL: 73.2,
  BTC: 61670.0,
  ETH: 1698.5,
  USDC: 1.0,
  WIF: 0.14,
  BONK: 0.0000022,
  PEPE: 0.000012,
  DOGE: 0.18,
  TRUMP: 12.0,
  FARTCOIN: 0.45,
};

export async function fetchGatewayJson<T>(
  path: string,
  init?: RequestInit & { timeoutMs?: number },
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? 8000);
  try {
    const res = await fetch(`${TM_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text };
    }
    if (!res.ok) {
      const msg =
        parsed && typeof parsed === "object" && "message" in parsed
          ? String((parsed as { message: unknown }).message)
          : text || `HTTP ${res.status}`;
      throw new Error(`Gateway ${path} failed (${res.status}): ${msg}`);
    }
    return parsed as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getCatalogSnapshot(): Promise<{
  totalCount: number;
  assets: RawGatewayAsset[];
}> {
  if (catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return { totalCount: catalogCache.totalCount, assets: catalogCache.assets };
  }

  try {
    const res = await fetchGatewayJson<{
      data: RawGatewayAsset[];
      pagination?: { limit?: number };
    }>("/v1/gateway/assets", { timeoutMs: 10000 });

    if (Array.isArray(res.data) && res.data.length > 0) {
      catalogCache = {
        fetchedAt: Date.now(),
        totalCount: res.data.length,
        assets: res.data,
      };
      return { totalCount: res.data.length, assets: res.data };
    }
  } catch {
    // fallback below
  }

  if (catalogCache) {
    return { totalCount: catalogCache.totalCount, assets: catalogCache.assets };
  }

  return {
    totalCount: 2297,
    assets: FALLBACK_ASSETS,
  };
}

function rankAssetListing(a: RawGatewayAsset): number {
  let score = 0;
  if (a.chain === "solana") score += 100;
  else if (a.chain === "base") score += 60;
  else if (a.chain === "hypercore-spot") score += 40;
  else if (a.venue === "cefi") score += 20;

  if (a.venue === "defi") score += 10;
  if (a.tradeable !== false) score += 5;
  return score;
}

export async function resolveCatalogAsset(
  symbolInput: string,
): Promise<{ raw: RawGatewayAsset | null; catalog: CatalogAsset }> {
  const sym = normalizeSymbolInput(symbolInput);
  const { assets } = await getCatalogSnapshot();

  const matches = assets.filter((a) => a.symbol.toUpperCase() === sym);
  matches.sort((a, b) => rankAssetListing(b) - rankAssetListing(a));
  const best = matches[0] ?? null;

  if (best) {
    return {
      raw: best,
      catalog: {
        assetId: best.id,
        symbol: best.symbol.toUpperCase(),
        name: best.name,
        assetClass: best.asset_class,
        chain: best.chain ?? best.venue ?? "cefi",
        tier: classifyAssetTier(best.symbol, best.asset_class),
      },
    };
  }

  const tier = classifyAssetTier(sym);
  return {
    raw: null,
    catalog: {
      assetId: `unlisted-${sym.toLowerCase()}`,
      symbol: sym,
      name: sym,
      assetClass: tier === "stock" ? "stock" : "crypto",
      chain: "solana",
      tier,
    },
  };
}

export async function fetchMarketPrice(symbolInput: string): Promise<{
  priceUsd: number;
  change24hPct?: number;
  source: "defi_market_prices" | "reference";
}> {
  const sym = normalizeSymbolInput(symbolInput);
  const cached = priceCache.get(sym);
  if (cached && Date.now() - cached.fetchedAt < PRICE_TTL_MS) {
    return {
      priceUsd: cached.priceUsd,
      change24hPct: cached.change24hPct,
      source: "defi_market_prices",
    };
  }

  try {
    const res = await fetchGatewayJson<{
      symbol: string;
      candles?: Array<{
        interval: string;
        openPrice: string;
        closePrice: string;
      }>;
    }>(`/v1/defi/market/prices?symbol=${encodeURIComponent(sym)}`, {
      timeoutMs: 4500,
    });

    const candles = res.candles ?? [];
    const latest =
      candles.find((c) => c.interval === "30s") ??
      candles.find((c) => c.interval === "1h") ??
      candles[0];

    const closePrice = latest ? Number(latest.closePrice) : NaN;
    if (Number.isFinite(closePrice) && closePrice > 0) {
      const c24 = candles.find((c) => c.interval === "24h");
      let change24hPct: number | undefined;
      if (c24) {
        const open24 = Number(c24.openPrice);
        const close24 = Number(c24.closePrice);
        if (Number.isFinite(open24) && open24 > 0 && Number.isFinite(close24)) {
          change24hPct = Number((((close24 - open24) / open24) * 100).toFixed(2));
        }
      }
      priceCache.set(sym, {
        priceUsd: closePrice,
        change24hPct,
        fetchedAt: Date.now(),
      });
      return { priceUsd: closePrice, change24hPct, source: "defi_market_prices" };
    }
  } catch {
    // fallback to reference
  }

  return {
    priceUsd: REFERENCE_PRICES[sym] ?? 1.0,
    change24hPct: 0,
    source: "reference",
  };
}

export async function getFeaturedCatalogWithPrices(): Promise<{
  totalCatalogCount: number;
  featured: CatalogAsset[];
  updatedAt: string;
}> {
  const { totalCount } = await getCatalogSnapshot();
  const featured = await Promise.all(
    CURATED_SYMBOLS.map(async (sym) => {
      const [{ catalog }, price] = await Promise.all([
        resolveCatalogAsset(sym),
        fetchMarketPrice(sym),
      ]);
      return {
        ...catalog,
        priceUsd: price.priceUsd,
        change24hPct: price.change24hPct,
      };
    }),
  );

  return {
    totalCatalogCount: totalCount,
    featured,
    updatedAt: new Date().toISOString(),
  };
}
