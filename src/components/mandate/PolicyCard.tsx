"use client";

import { Cpu, Lock, Rocket } from "lucide-react";
import type { MandatePolicy } from "@/types/mandate";
import { LANE, PRESETS, fmtUsd, previewLane, shortHash } from "./lib";

interface Props {
  policy: MandatePolicy;
  onChange: (patch: Partial<MandatePolicy>) => void;
  policyHash?: string;
  onPreset: (id: string) => void;
}

const SCALE_MAX = 500;

function Slider({
  label,
  value,
  min,
  max,
  step,
  color,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  color: string;
  onChange: (v: number) => void;
  hint: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <label className="eyebrow">{label}</label>
        <span className="num text-xl font-semibold" style={{ color }}>
          {fmtUsd(value, 0)}
        </span>
      </div>
      <input
        type="range"
        className="mandate-range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--pct" as string]: `${pct}%`, ["--fill" as string]: color }}
      />
      <div className="num mt-1.5 flex justify-between text-[10.5px] text-faint">
        <span>{fmtUsd(min, 0)}</span>
        <span className="text-muted">{hint}</span>
        <span>{fmtUsd(max, 0)}</span>
      </div>
    </div>
  );
}

function Toggle({
  label,
  sub,
  on,
  onChange,
  danger,
}: {
  label: string;
  sub: string;
  on: boolean;
  onChange: (v: boolean) => void;
  danger?: boolean;
}) {
  const color = danger ? "bg-crimson" : "bg-emerald";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/40 px-3 py-2.5 text-left transition hover:border-line-2"
    >
      <span>
        <span className="block text-[13px] font-medium">{label}</span>
        <span className="block text-[11px] text-muted">{sub}</span>
      </span>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? color : "bg-line-2"}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            on ? "left-[18px]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export default function PolicyCard({ policy, onChange, policyHash, onPreset }: Props) {
  const perPct = Math.min(100, (policy.maxPerTradeUsd / SCALE_MAX) * 100);
  const dailyPct = Math.min(100, (policy.dailyCapUsd / SCALE_MAX) * 100);
  const spentPct = Math.min(100, (policy.dailySpentUsd / SCALE_MAX) * 100);
  const remaining = Math.max(0, policy.dailyCapUsd - policy.dailySpentUsd);

  return (
    <section aria-label="Mandate policy" className="flex flex-col gap-4">
      {/* Physical card */}
      <div className="policy-card p-5">
        <div className="relative z-10">
          <div className="flex items-start justify-between">
            <div>
              <div className="eyebrow !text-emerald/80">Mandate · Agent Policy</div>
              <div className="mt-1 text-lg font-semibold tracking-tight">Agent-01 Trading Mandate</div>
            </div>
            <div className="flex h-9 w-11 items-center justify-center rounded-md border border-amber/40 bg-gradient-to-br from-amber/30 to-amber/5">
              <Cpu size={18} className="text-amber" />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div>
              <div className="eyebrow">Spent today</div>
              <div className="num text-lg font-semibold">{fmtUsd(policy.dailySpentUsd)}</div>
            </div>
            <div className="text-right">
              <div className="eyebrow">Daily remaining</div>
              <div className="num text-lg font-semibold text-emerald">{fmtUsd(remaining)}</div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-1.5 text-[10.5px] text-muted">
            <Lock size={11} className="text-emerald" />
            <span>policy_hash</span>
            <span className="hash text-ink/80">{policyHash ? shortHash(policyHash, 12, 8) : "computed on next plan"}</span>
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="panel space-y-6 p-5">
        <div>
          <div className="mb-1 flex items-center justify-end">
            <span className="num inline-flex items-center gap-1 rounded-full border border-amber/40 bg-amber/10 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-amber">
              <Lock size={9} />
              Hard Key Ceiling: $25
            </span>
          </div>
          <Slider
            label="Max per-trade cap"
            value={Math.min(25, policy.maxPerTradeUsd)}
            min={5}
            max={25}
            step={5}
            color="#F59E0B"
            hint="above → human co-sign"
            onChange={(v) => onChange({ maxPerTradeUsd: Math.min(25, v) })}
          />
        </div>
        <Slider
          label="Daily cap"
          value={policy.dailyCapUsd}
          min={25}
          max={500}
          step={25}
          color="#10B981"
          hint="above → hard block"
          onChange={(v) => onChange({ dailyCapUsd: v })}
        />
      </div>

      {/* Live budget & lane preview */}
      <div className="panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <span className="eyebrow">Live budget &amp; lane preview</span>
          <span className="num text-[10.5px] text-faint">$0 → $500</span>
        </div>

        <div className="relative h-4 overflow-visible rounded-full bg-obsidian">
          <div className="absolute inset-0 overflow-hidden rounded-full">
            <div
              className="absolute inset-y-0 left-0 bg-emerald/70 transition-all duration-300"
              style={{ width: `${perPct}%` }}
            />
            <div
              className="absolute inset-y-0 bg-amber/60 transition-all duration-300"
              style={{ left: `${perPct}%`, width: `${Math.max(0, dailyPct - perPct)}%` }}
            />
            <div
              className="absolute inset-y-0 bg-crimson/50 transition-all duration-300"
              style={{ left: `${dailyPct}%`, right: 0 }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-white/25 transition-all duration-500"
              style={{ width: `${spentPct}%` }}
            />
          </div>
          {PRESETS.map((p) => {
            const { lane } = previewLane(policy, p);
            const left = Math.min(98, (p.totalUsd / SCALE_MAX) * 100);
            return (
              <span
                key={p.id}
                className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-obsidian transition-all duration-300 ${LANE[lane].dot}`}
                style={{ left: `${left}%` }}
                title={`${p.short}: ${LANE[lane].label}`}
              />
            );
          })}
        </div>
        <div className="num relative mt-1.5 h-4 text-[10px] text-faint">
          <span className="absolute -translate-x-1/2 text-amber transition-all duration-300" style={{ left: `${Math.max(4, perPct)}%` }}>
            {fmtUsd(policy.maxPerTradeUsd, 0)}
          </span>
          <span className="absolute -translate-x-1/2 text-crimson/90 transition-all duration-300" style={{ left: `${Math.min(94, Math.max(14, dailyPct))}%` }}>
            {fmtUsd(policy.dailyCapUsd, 0)}
          </span>
        </div>

        <ul className="mt-3 space-y-2">
          {PRESETS.map((p) => {
            const r = previewLane(policy, p);
            const s = LANE[r.lane];
            return (
              <li key={p.id}>
                <button
                  onClick={() => onPreset(p.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all duration-300 hover:brightness-125 ${s.border} ${s.bg}`}
                >
                  <span
                    className={`num inline-flex min-w-[84px] shrink-0 items-center justify-center whitespace-nowrap rounded-md border px-2 py-1 text-center text-[10px] font-bold tracking-wider transition-colors duration-300 ${s.border} ${s.text}`}
                  >
                    {s.emoji} {s.label}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-medium leading-tight">{p.short}</span>
                    <span className="num mt-0.5 block text-[10.5px] leading-snug text-muted">{r.reason}</span>
                  </span>
                  <Rocket size={13} className="shrink-0 text-faint" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Toggles */}
      <div className="panel space-y-2 p-4">
        <div className="eyebrow mb-1 px-1">Asset firewall</div>
        <Toggle
          label="Tokenized U.S. Stocks"
          sub="NVDAX · AAPLX · SPYX · TSLAX · MSFTX"
          on={policy.allowTokenizedStocks}
          onChange={(v) => onChange({ allowTokenizedStocks: v })}
        />
        <Toggle
          label="Blue-Chip Crypto"
          sub="SOL · BTC · ETH · USDC"
          on={policy.allowBlueChipCrypto}
          onChange={(v) => onChange({ allowBlueChipCrypto: v })}
        />
        <div
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-crimson/35 bg-crimson/5 px-3 py-2.5 text-left"
          title="Always enforced server-side — cannot be disabled by prompt or client"
        >
          <span>
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
              Block Memecoins
              <span className="num inline-flex items-center gap-1 rounded border border-crimson/40 bg-crimson/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-crimson">
                <Lock size={9} />
                Enclave Invariant
              </span>
            </span>
            <span className="block text-[11px] text-muted">
              WIF · BONK · PEPE · DOGE · always locked ON server-side
            </span>
          </span>
          <span className="relative h-5 w-9 shrink-0 rounded-full bg-crimson opacity-90" aria-label="Always enabled">
            <span className="absolute left-[18px] top-0.5 h-4 w-4 rounded-full bg-white shadow" />
          </span>
        </div>
        <div className="num flex items-center justify-between px-1 pt-1 text-[10.5px] text-faint">
          <span>max slippage</span>
          <span className="text-muted">{(policy.maxSlippageBps / 100).toFixed(2)}%</span>
        </div>
      </div>
    </section>
  );
}
