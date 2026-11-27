"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import type { ExecutionResult } from "@/types/mandate";
import { type LiveStatus, api, fmtTime, fmtUsd, shortHash } from "./lib";

interface Props {
  open: boolean;
  onClose: () => void;
  liveStatus: LiveStatus | null;
  onRefreshStatus: () => void;
  onLiveExecuted: (res: ExecutionResult) => void;
}

export default function ProofDrawer({
  open,
  onClose,
  liveStatus,
  onRefreshStatus,
  onLiveExecuted,
}: Props) {
  const [symbol, setSymbol] = useState<"SOL" | "NVDAX">("SOL");
  const [amountUsd, setAmountUsd] = useState<number>(2);
  const [pin, setPin] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveResult, setLiveResult] = useState<ExecutionResult | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const proof = liveStatus?.proof ?? null;
  const verifiedLive = proof?.status === "verified_live";

  async function handleLiveTrade(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLiveResult(null);
    setRunning(true);
    const res = await api<ExecutionResult>("/api/live/trade", {
      pin: pin.trim(),
      symbol,
      amountUsd: Math.min(5, Math.max(1, amountUsd)),
    });
    setRunning(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? "Live trade failed");
      return;
    }
    setLiveResult(res.data);
    setPin("");
    onLiveExecuted(res.data);
    onRefreshStatus();
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Verified Mainnet Proof"
        className="slide-in-right flex h-full w-full max-w-lg flex-col border-l border-line-2 bg-obsidian shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="flex items-center gap-2.5">
            {verifiedLive ? (
              <BadgeCheck size={20} className="text-emerald" />
            ) : (
              <ShieldCheck size={20} className="text-emerald" />
            )}
            <div>
              <h2 className="text-base font-semibold leading-tight">Verified Mainnet Proof</h2>
              <p className="text-[11px] text-muted">True Markets Gateway · Solana Mainnet Settlement</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg border border-line p-1.5 text-muted transition hover:border-line-2 hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Gateway Live Readiness Status */}
          <div className="panel p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="eyebrow">Gateway Live Status</span>
              <span
                className={`num rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  liveStatus?.liveConfigured
                    ? "border-emerald/40 bg-emerald/10 text-emerald"
                    : "border-amber/40 bg-amber/10 text-amber"
                }`}
              >
                {liveStatus?.liveConfigured ? "LIVE KEYS READY" : "SIMULATED PREVIEW"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-line bg-obsidian/60 px-3 py-2">
                <div className="eyebrow">Org API Key</div>
                <div className={`num mt-0.5 font-medium ${liveStatus?.hasOrgKey ? "text-emerald" : "text-muted"}`}>
                  {liveStatus?.hasOrgKey ? "Connected" : "Not set"}
                </div>
              </div>
              <div className="rounded-lg border border-line bg-obsidian/60 px-3 py-2">
                <div className="eyebrow">P-256 Signer Key</div>
                <div className={`num mt-0.5 font-medium ${liveStatus?.hasSignerKey ? "text-emerald" : "text-muted"}`}>
                  {liveStatus?.hasSignerKey ? "Active" : "Ephemeral"}
                </div>
              </div>
            </div>
            {liveStatus?.demoSolanaAddress && (
              <div className="mt-2 rounded-lg border border-line bg-obsidian/60 px-3 py-2">
                <div className="eyebrow">Demo Solana Wallet</div>
                <div className="hash mt-0.5 text-[11px] text-ink/85">{liveStatus.demoSolanaAddress}</div>
              </div>
            )}
          </div>

          {/* Pinned Mainnet Proof Record */}
          {proof && (
            <div
              className={`panel p-4 ${
                verifiedLive ? "border-emerald/50 bg-emerald/5" : "border-line"
              }`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="eyebrow">Mainnet Settlement Receipt</span>
                <span
                  className={`num rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    verifiedLive
                      ? "border-emerald/50 bg-emerald/15 text-emerald"
                      : "border-amber/50 bg-amber/15 text-amber"
                  }`}
                >
                  {verifiedLive ? "VERIFIED LIVE" : "LIVE PIPELINE READY"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="eyebrow">Asset</div>
                  <div className="num mt-0.5 text-sm font-semibold">{proof.assetSymbol}</div>
                </div>
                <div>
                  <div className="eyebrow">Amount / Filled</div>
                  <div className="num mt-0.5 text-sm font-semibold text-emerald">
                    {fmtUsd(proof.amountUsd)} · {proof.filledQty}
                  </div>
                </div>
                <div>
                  <div className="eyebrow">Network</div>
                  <div className="num mt-0.5 text-ink/90">{proof.network}</div>
                </div>
                <div>
                  <div className="eyebrow">Timestamp</div>
                  <div className="num mt-0.5 text-ink/90">{fmtTime(proof.timestamp)}</div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="num inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-emerald/10 px-2.5 py-1 text-[10.5px] font-semibold text-emerald">
                  <Zap size={11} />
                  Gas Sponsored by True Markets ($0.00)
                </span>
              </div>

              <div className="mt-3 space-y-2 text-[11px]">
                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="eyebrow">Order ID</div>
                  <div className="hash mt-0.5 text-ink/90">{proof.orderId}</div>
                </div>
                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="eyebrow">Solana Tx Hash</div>
                  <div className="hash mt-0.5 text-ink/90">{proof.txHash}</div>
                </div>
                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="eyebrow">Signer Public Key (P-256)</div>
                  <div className="hash mt-0.5 text-muted">{shortHash(proof.signerPublicKeyHex, 18, 12)}</div>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-muted">
                {verifiedLive
                  ? proof.notes
                  : "Fund the configured Solana wallet and execute a PIN-gated trade below to record an on-chain receipt."}
              </p>

              {proof.solscanUrl && (
                <a
                  href={proof.solscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald/40 bg-emerald/15 px-3 py-2.5 text-xs font-semibold text-emerald transition hover:bg-emerald/25"
                >
                  Open Transaction on Solscan <ExternalLink size={13} />
                </a>
              )}
            </div>
          )}

          {/* PIN-Gated Live $2.00 Execution Panel */}
          <form onSubmit={handleLiveTrade} className="panel space-y-4 p-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="eyebrow !text-crimson/90">PIN-Gated Live Mainnet Trade</span>
                <span className="num rounded border border-crimson/40 bg-crimson/10 px-1.5 py-0.5 text-[10px] font-bold text-crimson">
                  HARD-CAPPED $5 MAX
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Executes a real single-asset True Markets Gateway order on Solana mainnet using real{" "}
                <span className="num text-ink/90">X-Stamp</span> P-256 signing.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="eyebrow mb-1.5 block">Asset</label>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-obsidian p-1">
                  {(["SOL", "NVDAX"] as const).map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => setSymbol(sym)}
                      className={`num rounded-lg py-1.5 text-xs font-semibold transition ${
                        symbol === sym ? "bg-emerald/15 text-emerald" : "text-muted hover:text-ink"
                      }`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="live-amount" className="eyebrow mb-1.5 block">
                  Amount (USD)
                </label>
                <input
                  id="live-amount"
                  type="number"
                  min={1}
                  max={5}
                  step={0.5}
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(Number(e.target.value))}
                  className="num w-full rounded-xl border border-line-2 bg-obsidian px-3 py-2 text-sm outline-none focus:border-emerald/60"
                />
              </div>
            </div>

            <div>
              <label htmlFor="live-pin" className="eyebrow mb-1.5 block">
                Operator PIN (MANDATE_LIVE_PIN)
              </label>
              <div className="relative">
                <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  id="live-pin"
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter live execution PIN"
                  autoComplete="off"
                  className="num w-full rounded-xl border border-line-2 bg-obsidian py-2.5 pl-9 pr-3 text-sm outline-none placeholder:text-faint focus:border-crimson/60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={running || !pin.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 py-3 text-xs font-bold text-obsidian transition hover:bg-emerald/90 disabled:opacity-50"
            >
              {running ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
              {running
                ? "Signing & Settling on Solana…"
                : `Execute Real ${fmtUsd(amountUsd)} ${symbol} Trade`}
            </button>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-crimson/40 bg-crimson/10 p-3 text-xs text-crimson">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span className="num">{error}</span>
              </div>
            )}

            {liveResult && (
              <div className="pop-in space-y-2 rounded-xl border border-emerald/50 bg-emerald/10 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-emerald">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 size={15} />
                    Live Order Settled · {fmtUsd(liveResult.totalUsdMoved)}
                  </span>
                  <span className="num rounded-full border border-emerald/40 bg-obsidian/60 px-2 py-0.5 text-[10px]">
                    Gas Sponsored ($0.00)
                  </span>
                </div>
                <div className="hash text-[10.5px] text-ink/90">orderId: {liveResult.orderId}</div>
                {liveResult.solscanUrl && (
                  <a
                    href={liveResult.solscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald underline"
                  >
                    Verify on Solscan <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
