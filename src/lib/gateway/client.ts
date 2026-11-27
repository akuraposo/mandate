import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { signGatewayAuthChallenge } from "@/lib/crypto/stamp";
import { normalizeSymbolInput } from "@/lib/policy/tiers";
import type { MainnetProofRecord } from "@/types/mandate";
import {
  fetchGatewayJson,
  fetchMarketPrice,
  getCatalogSnapshot,
  getFeaturedCatalogWithPrices,
  resolveCatalogAsset,
  type RawGatewayAsset,
} from "./public-market";
import verifiedProofFallback from "./verified-proof.json";

export {
  fetchMarketPrice,
  getCatalogSnapshot,
  getFeaturedCatalogWithPrices,
  resolveCatalogAsset,
  type RawGatewayAsset,
};

let cachedOrgToken: { token: string; orgId: string; expiresAtMs: number } | null = null;
let runtimeProofOverride: MainnetProofRecord | null = null;

function readOrgCredentials(): { keyId: string; privateKey: string } | null {
  const keyId = process.env.TM_API_KEY_ID?.trim();
  const priv = process.env.TM_API_PRIVATE_KEY_PEM?.trim();
  if (keyId && priv) {
    return { keyId, privateKey: priv };
  }

  const keyJson = process.env.TM_API_KEY_JSON?.trim();
  if (keyJson) {
    try {
      const parsed = JSON.parse(keyJson) as {
        key_id?: string;
        private_key?: unknown;
      };
      if (parsed.key_id && parsed.private_key) {
        return {
          keyId: parsed.key_id,
          privateKey:
            typeof parsed.private_key === "string"
              ? parsed.private_key
              : JSON.stringify(parsed.private_key),
        };
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const keyFile = process.env.TM_KEY_FILE?.trim();
  if (keyFile && existsSync(keyFile)) {
    try {
      const parsed = JSON.parse(readFileSync(keyFile, "utf8")) as {
        key_id?: string;
        private_key?: unknown;
      };
      if (parsed.key_id && parsed.private_key) {
        return {
          keyId: parsed.key_id,
          privateKey:
            typeof parsed.private_key === "string"
              ? parsed.private_key
              : JSON.stringify(parsed.private_key),
        };
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export interface GatewayEnvStatus {
  liveConfigured: boolean;
  hasOrgKey: boolean;
  hasSignerKey: boolean;
  demoUserId: string | null;
  demoSolanaAddress: string | null;
}

export function getGatewayEnvStatus(): GatewayEnvStatus {
  const creds = readOrgCredentials();
  const hasOrgKey = Boolean(creds);
  const hasSignerKey = Boolean(process.env.TM_SIGNER_PRIVATE_KEY_HEX?.trim());
  const demoUserId = process.env.TM_DEMO_USER_ID?.trim() || null;
  const demoSolanaAddress = process.env.TM_DEMO_SOLANA_ADDRESS?.trim() || null;

  return {
    liveConfigured: Boolean(hasOrgKey && hasSignerKey && demoUserId),
    hasOrgKey,
    hasSignerKey,
    demoUserId,
    demoSolanaAddress,
  };
}

export function readVerifiedProof(): MainnetProofRecord {
  if (runtimeProofOverride) {
    return runtimeProofOverride;
  }
  try {
    const filePath = resolve(process.cwd(), "src/lib/gateway/verified-proof.json");
    if (existsSync(filePath)) {
      return JSON.parse(readFileSync(filePath, "utf8")) as MainnetProofRecord;
    }
  } catch {
    // fallback to bundled JSON import
  }
  return verifiedProofFallback as MainnetProofRecord;
}

export function saveVerifiedProof(record: MainnetProofRecord): void {
  runtimeProofOverride = record;
  try {
    const filePath = resolve(process.cwd(), "src/lib/gateway/verified-proof.json");
    writeFileSync(filePath, JSON.stringify(record, null, 2) + "\n", "utf8");
  } catch {
    // Read-only filesystem in serverless: runtimeProofOverride still holds it
  }
}

/**
 * Mints a 1-hour organization Bearer JWT via POST /v1/auth/api-key/token.
 */
export async function mintOrgToken(): Promise<{
  token: string;
  organizationId: string;
}> {
  if (cachedOrgToken && Date.now() < cachedOrgToken.expiresAtMs - 5 * 60 * 1000) {
    return { token: cachedOrgToken.token, organizationId: cachedOrgToken.orgId };
  }

  const creds = readOrgCredentials();
  if (!creds) {
    throw new Error("True Markets organization API key is not configured.");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signGatewayAuthChallenge(
    creds.keyId,
    creds.privateKey,
    timestamp,
  );

  const minted = await fetchGatewayJson<{
    access_token: string;
    token_type: string;
    expires_in: string;
  }>("/v1/auth/api-key/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key_id: creds.keyId,
      timestamp,
      signature,
    }),
  });

  const payloadB64 = minted.access_token.split(".")[1] ?? "";
  const claims = JSON.parse(
    Buffer.from(payloadB64, "base64url").toString("utf8"),
  ) as { tm?: { organization_id?: string }; exp?: number };

  const organizationId = claims.tm?.organization_id ?? "";
  const expiresAtMs = claims.exp
    ? claims.exp * 1000
    : Date.now() + 55 * 60 * 1000;

  cachedOrgToken = {
    token: minted.access_token,
    orgId: organizationId,
    expiresAtMs,
  };

  return { token: minted.access_token, organizationId };
}

/**
 * Fetches a live quote for Preview Mode.
 * Uses authenticated POST /v1/gateway/quotes when org API key is configured,
 * and falls back seamlessly to unauthenticated GET /v1/defi/market/prices?symbol=...
 * so Preview Mode never fails with 401/400.
 */
export async function createGatewayQuote(params: {
  symbol: string;
  amountUsd: number;
  side?: "buy" | "sell";
}): Promise<{
  symbol: string;
  assetId: string;
  unitPriceUsd: number;
  estimatedQty: number;
  priceSource: "gateway_quote" | "defi_market_prices" | "reference";
  quoteExpiresAt: string;
}> {
  const sym = normalizeSymbolInput(params.symbol);
  const { catalog } = await resolveCatalogAsset(sym);
  const quoteExpiresAt = new Date(Date.now() + 120 * 1000).toISOString();
  const side = params.side ?? "buy";

  if (readOrgCredentials() && !catalog.assetId.startsWith("unlisted-")) {
    try {
      const { token } = await mintOrgToken();
      const q = await fetchGatewayJson<{
        qty?: string;
        price?: string;
        notional?: string;
        fee?: string;
      }>("/v1/gateway/quotes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          asset_id: catalog.assetId,
          qty: String(params.amountUsd),
          qty_unit: "quote",
          side,
        }),
        timeoutMs: 5000,
      });
      const price = Number(q.price);
      const qty = Number(q.qty);
      if (Number.isFinite(price) && price > 0 && Number.isFinite(qty) && qty > 0) {
        return {
          symbol: catalog.symbol,
          assetId: catalog.assetId,
          unitPriceUsd: price,
          estimatedQty: qty,
          priceSource: "gateway_quote",
          quoteExpiresAt,
        };
      }
    } catch {
      // Fall back cleanly to unauthenticated market prices
    }
  }

  const mkt = await fetchMarketPrice(sym);
  const unitPriceUsd = mkt.priceUsd > 0 ? mkt.priceUsd : 1.0;
  const estimatedQty = Number((params.amountUsd / unitPriceUsd).toFixed(8));

  return {
    symbol: catalog.symbol,
    assetId: catalog.assetId,
    unitPriceUsd,
    estimatedQty,
    priceSource: mkt.source,
    quoteExpiresAt,
  };
}

export interface GatewayOrderResponse {
  order_id: string;
  status: string;
  executed_qty?: string;
  executed_vwap?: string;
  fee?: string;
  tx_hash?: string;
  explorer_url?: string;
  failure_reason?: string;
  quote?: {
    qty?: string;
    price?: string;
    notional?: string;
    fee?: string;
    issues?: unknown[];
  };
  payloads: Array<{ digest: string; payload: string }>;
}

export async function createGatewayOrder(params: {
  userId: string;
  assetId: string;
  qty: string;
  qtyUnit: "quote" | "base";
  side: "buy" | "sell";
  type?: "market" | "limit";
}): Promise<GatewayOrderResponse> {
  const { token } = await mintOrgToken();
  return fetchGatewayJson<GatewayOrderResponse>("/v1/gateway/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "TM-On-Behalf-Of": params.userId,
    },
    body: JSON.stringify({
      asset_id: params.assetId,
      qty: params.qty,
      qty_unit: params.qtyUnit,
      side: params.side,
      type: params.type ?? "market",
    }),
    timeoutMs: 12000,
  });
}

export async function executeGatewayOrder(params: {
  userId: string;
  orderId: string;
  signatures: string[];
  authType?: "api_key" | "web_authn";
}): Promise<GatewayOrderResponse> {
  const { token } = await mintOrgToken();
  return fetchGatewayJson<GatewayOrderResponse>(
    `/v1/gateway/orders/${encodeURIComponent(params.orderId)}/execute`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "TM-On-Behalf-Of": params.userId,
      },
      body: JSON.stringify({
        signatures: params.signatures,
        auth_type: params.authType ?? "api_key",
      }),
      timeoutMs: 15000,
    },
  );
}

export async function getGatewayOrder(params: {
  userId: string;
  orderId: string;
}): Promise<GatewayOrderResponse> {
  const { token } = await mintOrgToken();
  return fetchGatewayJson<GatewayOrderResponse>(
    `/v1/gateway/orders/${encodeURIComponent(params.orderId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "TM-On-Behalf-Of": params.userId,
      },
      timeoutMs: 10000,
    },
  );
}

export async function cancelAllGatewayOrders(params: {
  userId: string;
  venue?: "defi" | "cefi";
}): Promise<{ canceled_count: number }> {
  const { token } = await mintOrgToken();
  return fetchGatewayJson<{ canceled_count: number }>("/v1/gateway/orders/all/cancel", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "TM-On-Behalf-Of": params.userId,
    },
    body: JSON.stringify({ venue: params.venue ?? "defi" }),
    timeoutMs: 10000,
  });
}

export interface GatewayBalanceItem {
  asset_id: string;
  symbol: string;
  name: string;
  chain: string | null;
  venue: "defi" | "cefi";
  total: string;
  available: string;
  held: string;
}

export async function getGatewayBalances(params: {
  userId: string;
}): Promise<GatewayBalanceItem[]> {
  const { token } = await mintOrgToken();
  const res = await fetchGatewayJson<{ data: GatewayBalanceItem[] }>(
    "/v1/gateway/balances",
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "TM-On-Behalf-Of": params.userId,
      },
      timeoutMs: 10000,
    },
  );
  return res.data ?? [];
}

export interface GatewayTransferResponse {
  id: string;
  status: string;
  asset_symbol: string;
  tx_hash: string;
  explorer_url: string | null;
  payloads: Array<{ digest: string; payload: string }>;
}

export async function createGatewayTransfer(params: {
  userId: string;
  assetId: string;
  qty: string;
  qtyUnit: "base" | "quote";
  to: string;
}): Promise<GatewayTransferResponse> {
  const { token } = await mintOrgToken();
  return fetchGatewayJson<GatewayTransferResponse>("/v1/gateway/transfers", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "TM-On-Behalf-Of": params.userId,
    },
    body: JSON.stringify({
      asset_id: params.assetId,
      qty: params.qty,
      qty_unit: params.qtyUnit,
      to: params.to,
    }),
    timeoutMs: 12000,
  });
}

export async function executeGatewayTransfer(params: {
  userId: string;
  transferId: string;
  signatures: string[];
  authType?: "api_key" | "web_authn";
}): Promise<GatewayTransferResponse> {
  const { token } = await mintOrgToken();
  return fetchGatewayJson<GatewayTransferResponse>(
    `/v1/gateway/transfers/${encodeURIComponent(params.transferId)}/execute`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "TM-On-Behalf-Of": params.userId,
      },
      body: JSON.stringify({
        signatures: params.signatures,
        auth_type: params.authType ?? "api_key",
      }),
      timeoutMs: 15000,
    },
  );
}

export async function getOrgTransactions(params: {
  organizationId: string;
  type?: "order" | "transfer";
}): Promise<Array<Record<string, unknown>>> {
  const { token } = await mintOrgToken();
  const q = params.type ? `?type=${encodeURIComponent(params.type)}` : "";
  const res = await fetchGatewayJson<{ data: Array<Record<string, unknown>> }>(
    `/v1/gateway/organizations/${encodeURIComponent(params.organizationId)}/transactions${q}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 10000,
    },
  );
  return res.data ?? [];
}
