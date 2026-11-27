"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRightCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  OctagonAlert,
  PlayCircle,
  X,
} from "lucide-react";
import { type AppMode, api } from "./lib";

interface FreezeResponse {
  frozen?: boolean;
  action?: string;
  mode?: string;
  cancelledOrders?: number;
  sweepReceipt?: {
    transferId?: string;
    destinationAddress?: string;
    status?: string;
    timestamp?: string;
  };
  message?: string;
  timestamp?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  mode: AppMode;
  frozen: boolean;
  onFrozenChange: (frozen: boolean, note: string) => void;
}

export default function FreezeModal({ open, onClose, mode, frozen, onFrozenChange }: Props) {
  const [destination, setDestination] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState<"freeze" | "unfreeze" | "sweep" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<FreezeResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const needsPin = mode === "live" && !pin.trim();

  async function run(action: "freeze" | "unfreeze" | "sweep") {
    if (mode === "live" && !pin.trim()) {
      setError("Operator PIN (MANDATE_LIVE_PIN) is required for live emergency actions.");
      return;
    }
    setError(null);
    setReceipt(null);
    setBusy(action);
    const body: Record<string, unknown> = { mode, action };
    if (mode === "live") {
      body.pin = pin.trim();
    }
    if (action === "sweep" && destination.trim()) {
      body.destinationAddress = destination.trim();
    }
    const res = await api<FreezeResponse>("/api/emergency/freeze", body);
    setBusy(null);
    if (!res.ok) {
      setError(res.error ?? "Emergency request failed");
      return;
    }
    setReceipt(res.data ?? { action, mode, message: `Action ${action} completed` });
    if (mode === "live") setPin("");
    if (action === "freeze" || action === "sweep") {
      onFrozenChange(
        true,
        action === "sweep"
          ? `Emergency freeze + sweep initiated (${destination.trim() || "self-custody vault"})`
          : "Emergency kill switch engaged — all autonomous signing halted",
      );
    } else if (action === "unfreeze") {
      onFrozenChange(false, "Mandate unfrozen by operator");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Emergency Freeze and Sweep"
        className="pop-in w-full max-w-lg overflow-hidden rounded-2xl border border-crimson/50 bg-obsidian shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-crimson/30 bg-crimson/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <OctagonAlert size={20} className="text-crimson" />
            <div>
              <h2 className="text-base font-semibold text-white">Emergency Freeze &amp; Sweep</h2>
              <p className="text-[11px] text-crimson/85">
                Kill switch · Revokes agent signing &amp; cancels open Gateway orders
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border border-crimson/30 p-1.5 text-crimson/80 transition hover:bg-crimson/20 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="flex items-center justify-between rounded-xl border border-line bg-card px-4 py-3 text-xs">
            <div>
              <div className="eyebrow">Current Status</div>
              <div className={`mt-0.5 text-sm font-bold ${frozen ? "text-crimson" : "text-emerald"}`}>
                {frozen ? "MANDATE FROZEN — SIGNING LOCKED" : "ACTIVE — GUARDRAILS ONLINE"}
              </div>
            </div>
            <span className="num rounded-md border border-line-2 bg-obsidian px-2 py-1 text-[10.5px] uppercase text-muted">
              {mode} mode
            </span>
          </div>

          {mode === "live" && (
            <div className="rounded-xl border border-crimson/40 bg-crimson/5 p-3.5">
              <label htmlFor="freeze-pin" className="eyebrow mb-1.5 block !text-crimson">
                Operator PIN Required for Live Mainnet Actions (MANDATE_LIVE_PIN)
              </label>
              <div className="relative">
                <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-crimson/70" />
                <input
                  id="freeze-pin"
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter live operator PIN"
                  autoComplete="off"
                  className="num w-full rounded-xl border border-crimson/40 bg-obsidian py-2 pl-9 pr-3 text-xs outline-none placeholder:text-faint focus:border-crimson"
                />
              </div>
            </div>
          )}

          {/* Freeze / Unfreeze */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy !== null || frozen || needsPin}
              onClick={() => run("freeze")}
              className="flex items-center justify-center gap-2 rounded-xl bg-crimson px-4 py-3 text-xs font-bold text-white transition hover:bg-crimson/90 disabled:opacity-40"
            >
              {busy === "freeze" ? <Loader2 size={15} className="animate-spin" /> : <OctagonAlert size={15} />}
              Freeze Mandate Now
            </button>
            <button
              type="button"
              disabled={busy !== null || !frozen || needsPin}
              onClick={() => run("unfreeze")}
              className="flex items-center justify-center gap-2 rounded-xl border border-emerald/50 bg-emerald/15 px-4 py-3 text-xs font-bold text-emerald transition hover:bg-emerald/25 disabled:opacity-40"
            >
              {busy === "unfreeze" ? <Loader2 size={15} className="animate-spin" /> : <PlayCircle size={15} />}
              Unfreeze Mandate
            </button>
          </div>

          {/* Non-custodial Sweep */}
          <div className="panel space-y-3 p-4">
            <div>
              <div className="eyebrow">Non-Custodial Emergency Sweep</div>
              <p className="mt-1 text-xs text-muted">
                Cancels all open orders (<span className="num">POST /v1/gateway/orders/all/cancel</span>) and sweeps
                assets directly to your self-custody Solana address (<span className="num">POST /v1/gateway/transfers</span>).
              </p>
            </div>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Destination Solana address (e.g. 7xKX...9pQz)"
              className="num w-full rounded-xl border border-line-2 bg-obsidian px-3.5 py-2.5 text-xs outline-none placeholder:text-faint focus:border-crimson/60"
            />
            <button
              type="button"
              disabled={busy !== null || needsPin}
              onClick={() => run("sweep")}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-crimson/50 bg-crimson/15 px-4 py-2.5 text-xs font-bold text-crimson transition hover:bg-crimson/25 disabled:opacity-40"
            >
              {busy === "sweep" ? <Loader2 size={15} className="animate-spin" /> : <ArrowRightCircle size={15} />}
              Freeze + Sweep Funds to Self-Custody
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-crimson/50 bg-crimson/10 p-3 text-xs text-crimson">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span className="num">{error}</span>
            </div>
          )}

          {receipt && (
            <div className="pop-in space-y-1.5 rounded-xl border border-emerald/40 bg-emerald/10 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald">
                <CheckCircle2 size={15} />
                {receipt.message ?? "Emergency instruction acknowledged"}
              </div>
              <pre className="num max-h-36 overflow-auto rounded border border-line bg-obsidian/70 p-2 text-[10.5px] text-ink/85">
                {JSON.stringify(receipt, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
