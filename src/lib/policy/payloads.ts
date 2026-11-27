import { createHash } from "node:crypto";
import type { TradeLeg, UnsignedPayload } from "@/types/mandate";

/**
 * Canonical deterministic unsigned Turnkey transaction intent builder.
 * Shared between the isolated planner and firewall execution routes so
 * payload integrity is verified end-to-end against forged payload swaps.
 */
export function buildDeterministicUnsignedPayloads(
  planId: string,
  legs: TradeLeg[],
  quoteExpiresAt: string,
): UnsignedPayload[] {
  return legs.map((leg, index) => {
    const network = leg.symbol === "ETH" ? "base" : "solana";
    const txIntent = {
      type: "ACTIVITY_TYPE_SIGN_TRANSACTION_V2",
      planId,
      legIndex: index,
      assetId: leg.assetId,
      symbol: leg.symbol,
      chain: network,
      side: leg.side,
      notionalUsd: leg.amountUsd,
      estimatedQty: leg.estimatedQty,
      unitPriceUsd: leg.unitPriceUsd,
      quoteExpiresAt,
      gasSponsoredBy: "TrueMarkets",
    };

    const unsignedHex = Buffer.from(JSON.stringify(txIntent), "utf8").toString(
      "hex",
    );
    const payloadId = `pl_${createHash("sha256")
      .update(unsignedHex)
      .digest("hex")
      .slice(0, 12)}`;

    return {
      payloadId,
      network,
      unsignedHex,
      humanSummary: `${leg.side.toUpperCase()} ${leg.estimatedQty.toFixed(6)} ${leg.symbol} ($${leg.amountUsd.toFixed(2)} USDC @ $${leg.unitPriceUsd.toFixed(2)}) · Gas Sponsored`,
    };
  });
}
