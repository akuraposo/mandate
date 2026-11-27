"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  RefreshCcw,
  ShieldOff,
  Send,
  XCircle,
  Zap,
} from "lucide-react";
import type { AgentPlanResponse, ExecutionResult } from "@/types/mandate";
import { LANE, PRESETS, fmtClock, fmtPrice, fmtQty, fmtUsd } from "./lib";

interface Props {
  prompt: string;
  onPrompt: (v: string) => void;
  onSubmit: () => void;
  onPreset: (id: string) => void;
  activePreset: string | null;
  plan: AgentPlanResponse | null;
  planStamp: number; // client receipt time (ms) for countdown
  quoteExpiresAtMs: number | null;
  planLoading: boolean;
  planError: string | null;
  result: ExecutionResult | null;
  execError: string | null;
  executing: boolean;
  onExecute: () => void;
  onRefresh: () => void;
  browserKeyHex: string | null;
  maxPerTradeUsd: number;
  onTestBypass: () => void;
  bypassTesting: boolean;
  bypassResponse: { status: number; code: string; detail: string } | null;
}

const QUOTE_TTL_MS = 120_000;

function useNow(interval = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

export default function AgentCenter(p: Props) {
  const now = useNow();
  const { plan } = p;
  const lane = plan?.evaluation.lane ?? null;
  const style = lane ? LANE[lane] : null;
  const remainingMs = p.quoteExpiresAtMs !== null ? p.quoteExpiresAtMs - now : QUOTE_TTL_MS;
  const expired = plan !== null && p.quoteExpiresAtMs !== null && remainingMs <= 0 && !p.result;
  const countdownPct = Math.max(0, Math.min(100, (remainingMs / QUOTE_TTL_MS) * 100));
  const done = p.result !== null;

  let actionLabel = "";
  let actionIcon = <Zap size={16} />;
  let actionClass = "";
  if (lane === "GREEN_AUTO") {
    actionLabel = "Execute Autonomous";
    actionIcon = <Zap size={16} />;
    actionClass = "bg-emerald text-obsidian hover:bg-emerald/90 shadow-[0_0_30px_-6px_rgba(16,185,129,0.7)]";
  } else if (lane === "YELLOW_COSIGN") {
    actionLabel = "Sign with Browser P-256 Key";
    actionIcon = <Fingerprint size={16} />;
    actionClass = "bg-amber text-obsidian hover:bg-amber/90 shadow-[0_0_30px_-6px_rgba(245,158,11,0.7)]";
  } else if (lane === "RED_BLOCKED") {
    actionLabel = "Simulate Rogue Sign Attempt → Prove 0x00 Block";
    actionIcon = <ShieldOff size={16} />;
    actionClass = "bg-crimson text-white hover:bg-crimson/90 shadow-[0_0_30px_-6px_rgba(239,68,68,0.7)]";
  }

  return (
    <section aria-label="AI agent command center" className="flex flex-col gap-4">
      {/* Command input */}
      <div className="panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-line-2 bg-card-2">
              <Bot size={15} className="text-emerald" />
            </div>
            <div>
              <div className="text-sm font-semibold leading-none">AI Agent Command Center</div>
              <div className="mt-1 text-[11px] text-muted">The agent proposes. The firewall decides.</div>
            </div>
          </div>
          <span className="flex items-center gap-1.5 rounded-full border border-emerald/30 bg-emerald/10 px-2.5 py-1 text-[10.5px] font-semibold text-emerald">
            <KeyRound size={11} />
            Agent Plan Route: Zero Key Access
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            p.onSubmit();
          }}
          className="flex gap-2"
        >
          <input
            value={p.prompt}
            onChange={(e) => p.onPrompt(e.target.value)}
            placeholder='Tell the agent what to do — e.g. "Buy $15 of SOL and $10 of TSLAX"'
            className="min-w-0 flex-1 rounded-xl border border-line-2 bg-obsidian px-4 py-3 text-sm outline-none transition placeholder:text-faint focus:border-emerald/60 focus:ring-2 focus:ring-emerald/20"
            aria-label="Agent prompt"
          />
          <button
            type="submit"
            disabled={p.planLoading || !p.prompt.trim()}
            className="flex items-center gap-2 rounded-xl border border-line-2 bg-card-2 px-4 text-sm font-medium transition hover:border-emerald/50 disabled:opacity-40"
          >
            {p.planLoading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            <span className="hidden sm:inline">Plan</span>
          </button>
        </form>

        <div className="mt-3 grid gap-2">
          {PRESETS.map((pr) => {
            const s = LANE[pr.id === "green" ? "GREEN_AUTO" : pr.id === "red" ? "RED_BLOCKED" : "YELLOW_COSIGN"];
            const active = p.activePreset === pr.id;
            return (
              <button
                key={pr.id}
                onClick={() => p.onPreset(pr.id)}
                disabled={p.planLoading}
                className={`group flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all ${s.border} ${s.bg} ${
                  active ? "ring-2 ring-offset-0" : ""
                } hover:brightness-125 disabled:opacity-60`}
                style={active ? { boxShadow: `0 0 0 2px ${s.hex}55` } : undefined}
              >
                <span className="text-lg leading-none">{pr.emoji}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{pr.label}</span>
                <span className={`num rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${s.border} ${s.text}`}>
                  1-CLICK
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Plan */}
      {p.planError && (
        <div className="panel flex items-start gap-3 border-crimson/40 p-4 text-sm">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-crimson" />
          <div>
            <div className="font-semibold text-crimson">Planner error</div>
            <div className="num text-xs text-muted">{p.planError}</div>
          </div>
        </div>
      )}

      {!plan && !p.planLoading && !p.planError && (
        <div className="panel flex flex-col items-center gap-2 border-dashed p-8 text-center">
          <Zap size={22} className="text-emerald" />
          <div className="text-sm font-medium">Click a demo pill to see the firewall decide in &lt;1 second</div>
          <div className="max-w-sm text-xs text-muted">
            No login, no wallet. Prices are live from the True Markets Gateway; signatures are real P-256.
          </div>
        </div>
      )}

      {p.planLoading && !plan && (
        <div className="panel relative overflow-hidden p-8">
          <div className="sweep absolute inset-0" />
          <div className="flex items-center justify-center gap-2 text-sm text-muted">
            <Loader2 size={16} className="animate-spin text-emerald" /> Agent is parsing intent &amp; fetching live quotes…
          </div>
        </div>
      )}

      {plan && style && (
        <div
          key={plan.planId}
          className={`panel fade-up overflow-hidden transition-opacity ${p.planLoading ? "opacity-60" : ""}`}
          style={{ borderColor: `${style.hex}55` }}
        >
          {/* verdict header */}
          <div className={`flex flex-wrap items-center gap-3 border-b px-5 py-4 ${style.bg} ${style.border}`}>
            <span className={`num rounded-md border px-2.5 py-1 text-xs font-bold tracking-wider ${style.border} ${style.text}`}>
              {style.emoji} {style.label}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{plan.evaluation.summary}</div>
              <div className="num text-[11px] text-muted">{plan.evaluation.reasonCode}</div>
            </div>
            <div className="text-right">
              <div className="eyebrow">Total</div>
              <div className="num text-xl font-semibold">{fmtUsd(plan.totalUsd)}</div>
            </div>
          </div>

          <div className="space-y-5 p-5">
            {/* agent reasoning */}
            <div className="rounded-xl border border-line bg-obsidian/50 p-3.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="eyebrow">Agent reasoning</span>
                <span className="num rounded border border-line-2 px-1.5 py-0.5 text-[10px] text-muted">
                  parser: {plan.parserMode}
                </span>
              </div>
              <p className="text-[13px] leading-relaxed text-ink/90">{plan.agentReasoning}</p>
              <p className="num mt-2 flex items-start gap-1.5 text-[10.5px] text-emerald/90">
                <KeyRound size={11} className="mt-0.5 shrink-0" />
                {plan.isolationNotice}
              </p>
            </div>

            {/* legs */}
            <div>
              <div className="eyebrow mb-2">Trade legs · live gateway prices</div>
              {plan.legs.length === 0 ? (
                <div className="rounded-xl border border-crimson/30 bg-crimson/5 px-4 py-3 text-xs text-crimson">
                  No executable legs — 0 unsigned payloads produced. Nothing can be signed.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full min-w-[460px] text-left text-[12.5px]">
                    <thead className="bg-obsidian/60 text-[10px] uppercase tracking-wider text-muted">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Asset</th>
                        <th className="px-3 py-2 text-right font-semibold">Amount</th>
                        <th className="px-3 py-2 text-right font-semibold">Unit price</th>
                        <th className="px-3 py-2 text-right font-semibold">Est. qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {plan.legs.map((l, i) => (
                        <tr key={`${l.assetId}-${i}`}>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{l.symbol}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${
                                  l.tier === "blocked"
                                    ? "bg-crimson/15 text-crimson"
                                    : l.tier === "stock"
                                      ? "bg-sky-500/15 text-sky-300"
                                      : "bg-violet-500/15 text-violet-300"
                                }`}
                              >
                                {l.tier === "blocked" ? "memecoin" : l.tier === "stock" ? "stock" : "blue-chip"}
                              </span>
                            </div>
                            <div className="max-w-[180px] truncate text-[11px] text-muted">{l.assetName}</div>
                          </td>
                          <td className="num px-3 py-2.5 text-right font-medium">{fmtUsd(l.amountUsd)}</td>
                          <td className="num px-3 py-2.5 text-right">
                            {fmtPrice(l.unitPriceUsd)}
                            <div className="text-[9.5px] text-faint">
                              {l.priceSource === "defi_market_prices"
                                ? "True Markets spot"
                                : l.priceSource === "gateway_quote"
                                  ? "Gateway quote"
                                  : "Reference price"}
                            </div>
                          </td>
                          <td className="num px-3 py-2.5 text-right">{fmtQty(l.estimatedQty)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* countdown */}
            {plan.legs.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="eyebrow">Live quote validity</span>
                  <span
                    className={`num text-base font-semibold ${
                      done ? "text-muted" : expired ? "text-crimson" : remainingMs < 20_000 ? "text-amber" : "text-ink"
                    }`}
                  >
                    {done ? "SETTLED" : expired ? "EXPIRED" : fmtClock(remainingMs)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-obsidian">
                  <div
                    className="h-full rounded-full transition-[width] duration-300 ease-linear"
                    style={{
                      width: `${done ? 0 : countdownPct}%`,
                      background: expired ? "#EF4444" : remainingMs < 20_000 ? "#F59E0B" : "#10B981",
                    }}
                  />
                </div>
              </div>
            )}

            {/* checklist */}
            <div>
              <div className="eyebrow mb-2">Policy rule checklist</div>
              <ul className="space-y-1.5">
                {plan.evaluation.checks.map((c) => (
                  <li
                    key={c.ruleId}
                    className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-[12.5px] ${
                      c.passed ? "border-line bg-obsidian/30" : "border-crimson/30 bg-crimson/5"
                    }`}
                  >
                    {c.passed ? (
                      <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald" />
                    ) : (
                      <XCircle size={15} className="mt-0.5 shrink-0 text-crimson" />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium">{c.label}</div>
                      <div className="num text-[11px] text-muted">{c.detail}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* key info for yellow */}
            {lane === "YELLOW_COSIGN" && (
              <div className="space-y-2.5 rounded-xl border border-amber/30 bg-amber/5 p-3.5 text-[11.5px] leading-relaxed text-amber/90">
                <div>
                  <b>Server cannot sign this.</b> The autonomous key is capped at{" "}
                  <span className="num font-semibold">{fmtUsd(p.maxPerTradeUsd, 0)}</span>.
                  Your browser mints a <b>non-extractable P-256 key</b> (crypto.subtle) and signs the payload digest locally.
                  {p.browserKeyHex && (
                    <div className="hash mt-1 text-[10.5px] text-amber/70">
                      session key: {p.browserKeyHex.slice(0, 26)}…
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={p.onTestBypass}
                    disabled={p.bypassTesting || p.executing}
                    className="num inline-flex items-center gap-1.5 rounded-lg border border-amber/40 bg-obsidian/70 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber transition hover:border-amber hover:bg-amber/15 disabled:opacity-50"
                  >
                    {p.bypassTesting ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <ShieldOff size={12} />
                    )}
                    {p.bypassTesting
                      ? "Testing /api/firewall/sign-autonomous…"
                      : "Test Autonomous Bypass → Expect HTTP 403"}
                  </button>
                </div>

                {p.bypassResponse && (
                  <div className="pop-in rounded-lg border border-crimson/50 bg-crimson/10 px-3 py-2 text-[11px] text-crimson">
                    <div className="num font-bold">
                      HTTP {p.bypassResponse.status} · {p.bypassResponse.code}
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-crimson/90">
                      {p.bypassResponse.detail}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* action */}
            {done ? (
              <div className="flex items-center gap-2 rounded-xl border border-line bg-obsidian/50 px-4 py-3 text-sm">
                {p.result?.status === "completed" ? (
                  <CheckCircle2 size={16} className="text-emerald" />
                ) : (
                  <ShieldOff size={16} className="text-crimson" />
                )}
                <span className="font-medium">
                  {p.result?.status === "completed"
                    ? `Settled · ${fmtUsd(p.result.totalUsdMoved)} moved`
                    : `Blocked · ${fmtUsd(p.result?.totalUsdMoved ?? 0)} moved`}
                </span>
                <span className="ml-auto text-xs text-muted">Inspect the seal →</span>
              </div>
            ) : expired ? (
              <button
                onClick={p.onRefresh}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-line-2 bg-card-2 px-4 py-3.5 text-sm font-semibold transition hover:border-emerald/50"
              >
                <RefreshCcw size={15} /> Quote expired — Refresh live quotes
              </button>
            ) : (
              <button
                onClick={p.onExecute}
                disabled={p.executing || p.planLoading}
                className={`flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3.5 text-sm font-bold transition disabled:opacity-60 ${actionClass}`}
              >
                {p.executing ? <Loader2 size={16} className="animate-spin" /> : actionIcon}
                {p.executing ? "Working…" : actionLabel}
              </button>
            )}

            {p.execError && (
              <div className="flex items-start gap-2 rounded-xl border border-crimson/40 bg-crimson/10 px-3 py-2.5 text-xs text-crimson">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span className="num">{p.execError}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
