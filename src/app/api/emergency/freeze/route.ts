import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAutonomousSignerKeyPair,
  stampTurnkeyPayload,
} from "@/lib/crypto/stamp";
import {
  cancelAllGatewayOrders,
  createGatewayTransfer,
  executeGatewayTransfer,
  getGatewayBalances,
  getGatewayEnvStatus,
} from "@/lib/gateway/client";
import { setServerFrozen, verifyLivePin } from "@/lib/policy/server-state";

export const dynamic = "force-dynamic";

const EmergencyFreezeSchema = z.object({
  mode: z.enum(["preview", "live"]),
  action: z.enum(["freeze", "unfreeze", "sweep"]),
  destinationAddress: z.string().trim().optional(),
  pin: z.string().optional(),
});

const SOLANA_BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = EmergencyFreezeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_EMERGENCY_REQUEST",
          detail: parsed.error.issues[0]?.message ?? "Invalid emergency action",
        },
        { status: 400 },
      );
    }

    const { mode, action, destinationAddress, pin } = parsed.data;
    const nowIso = new Date().toISOString();

    if (mode === "preview") {
      if (action === "unfreeze") {
        return NextResponse.json({
          frozen: false,
          action,
          mode,
          cancelledOrders: 0,
          message: "Preview mandate unfrozen. Cryptographic guardrails active.",
          timestamp: nowIso,
        });
      }

      if (action === "freeze") {
        return NextResponse.json({
          frozen: true,
          action,
          mode,
          cancelledOrders: 0,
          message:
            "Preview mandate frozen. Autonomous P-256 signer halted & simulated POST /v1/gateway/orders/all/cancel acknowledged.",
          timestamp: nowIso,
        });
      }

      // action === "sweep" in preview mode
      const dest =
        destinationAddress && destinationAddress.length > 0
          ? destinationAddress
          : "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

      if (destinationAddress && !SOLANA_BASE58_RE.test(destinationAddress)) {
        return NextResponse.json(
          {
            error: "INVALID_SOLANA_ADDRESS",
            detail: "Destination address must be a valid Solana base58 address.",
          },
          { status: 400 },
        );
      }

      return NextResponse.json({
        frozen: true,
        action,
        mode,
        cancelledOrders: 0,
        sweepReceipt: {
          transferId: `tr_preview_${randomUUID().slice(0, 8)}`,
          destinationAddress: dest,
          status: "simulated_completed",
          timestamp: nowIso,
        },
        message: `Mandate frozen & preview self-custody sweep prepared to ${dest}.`,
        timestamp: nowIso,
      });
    }

    // LIVE MODE — ALWAYS requires valid MANDATE_LIVE_PIN (fail-closed)
    const pinCheck = verifyLivePin(pin);
    if (!pinCheck.ok) {
      return NextResponse.json(
        { error: pinCheck.error, detail: pinCheck.detail },
        { status: pinCheck.status },
      );
    }

    const envStatus = getGatewayEnvStatus();
    if (!envStatus.liveConfigured || !envStatus.demoUserId) {
      return NextResponse.json(
        {
          error: "LIVE_MODE_NOT_CONFIGURED",
          detail:
            "Live Gateway credentials are not configured. Use Preview Mode or set Gateway keys in .env.local.",
        },
        { status: 400 },
      );
    }

    const userId = envStatus.demoUserId;

    if (action === "unfreeze") {
      setServerFrozen(false);
      return NextResponse.json({
        frozen: false,
        action,
        mode,
        cancelledOrders: 0,
        message: "Live operator unfreeze recorded.",
        timestamp: nowIso,
      });
    }

    setServerFrozen(true);
    const cancelRes = await cancelAllGatewayOrders({ userId, venue: "defi" });

    if (action === "freeze") {
      return NextResponse.json({
        frozen: true,
        action,
        mode,
        cancelledOrders: cancelRes.canceled_count ?? 0,
        message: `Live Gateway orders canceled (${cancelRes.canceled_count ?? 0}); mandate frozen.`,
        timestamp: nowIso,
      });
    }

    // Live Sweep
    if (!destinationAddress || !SOLANA_BASE58_RE.test(destinationAddress)) {
      return NextResponse.json(
        {
          error: "INVALID_SOLANA_ADDRESS",
          detail:
            "Live sweep requires a valid self-custody Solana destination address.",
        },
        { status: 400 },
      );
    }

    const balances = await getGatewayBalances({ userId });
    const sweepCandidate =
      balances.find(
        (b) =>
          b.chain === "solana" &&
          b.symbol.toUpperCase() === "USDC" &&
          Number(b.available) > 0,
      ) ??
      balances.find(
        (b) => b.chain === "solana" && Number(b.available) > 0 && b.asset_id,
      );

    if (!sweepCandidate) {
      return NextResponse.json({
        frozen: true,
        action,
        mode,
        cancelledOrders: cancelRes.canceled_count ?? 0,
        sweepReceipt: {
          destinationAddress,
          status: "no_available_solana_balance",
          timestamp: nowIso,
        },
        message:
          "Mandate frozen & open orders canceled; no positive Solana balance remaining to sweep.",
        timestamp: nowIso,
      });
    }

    const transfer = await createGatewayTransfer({
      userId,
      assetId: sweepCandidate.asset_id,
      qty: sweepCandidate.available,
      qtyUnit: "base",
      to: destinationAddress,
    });

    const signer = getAutonomousSignerKeyPair();
    const signatures = transfer.payloads.map(
      (p) => stampTurnkeyPayload(p.payload, signer.privateKeyHex).stampHeaderB64Url,
    );

    const executed = await executeGatewayTransfer({
      userId,
      transferId: transfer.id,
      signatures,
      authType: "api_key",
    });

    return NextResponse.json({
      frozen: true,
      action,
      mode,
      cancelledOrders: cancelRes.canceled_count ?? 0,
      sweepReceipt: {
        transferId: executed.id,
        destinationAddress,
        status: executed.status,
        txHash: executed.tx_hash,
        explorerUrl: executed.explorer_url,
        timestamp: nowIso,
      },
      message: `Mandate frozen & swept ${sweepCandidate.available} ${sweepCandidate.symbol} to ${destinationAddress}.`,
      timestamp: nowIso,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "EMERGENCY_ACTION_FAILED",
        detail: err instanceof Error ? err.message : "Emergency operation failed",
      },
      { status: 500 },
    );
  }
}
