"use client";

import { BadgeCheck, Database, OctagonAlert, ShieldCheck } from "lucide-react";
import type { AppMode } from "./lib";

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <defs>
        <linearGradient id="bm" x1="0" y1="0" x2="32" y2="32">
          <stop stopColor="#34D399" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
      <path
        d="M16 2 28 8v9c0 7-5 11.5-12 13C9 28.500 4 24 4 17V8l12-6Z"
        fill="url(#bm)"
        fillOpacity="0.14"
        stroke="url(#bm)"
        strokeWidth="1.6"
      />
      <path
        d="M10.500 21V12l5.500 5.500L21.500 12v9"
        stroke="#34D399"
        strokeWidth="2.200"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface Props {
  mode: AppMode;
  onMode: (m: AppMode) => void;
  catalogCount: number | null;
  frozen: boolean;
  liveConfigured: boolean | null;
  proofVerified: boolean;
  onProof: () => void;
  onFreeze: () => void;
}

export default function TopBar({
  mode,
  onMode,
  catalogCount,
  frozen,
  liveConfigured,
  proofVerified,
  onProof,
  onFreeze,
}: Props) {
  const count = (catalogCount ?? 2297).toLocaleString("en-US");
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-obsidian/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6 lg:flex-nowrap">
        <div className="flex shrink-0 items-center gap-2.5">
          <BrandMark size={30} />
          <div className="leading-none">
            <div className="text-[16px] font-semibold tracking-tight">Mandate</div>
            <div className="mt-0.5 hidden text-[10px] tracking-wide text-muted xl:block">
              AI agents · cryptographic guardrails
            </div>
          </div>
        </div>

        <div
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-card px-2.5 py-1 text-xs"
          title="Live True Markets Gateway catalog"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald" />
          </span>
          <Database size={12} className="text-muted" />
          <span className="num font-medium">
            {count}
            {catalogCount === null ? "+" : ""}
          </span>
          <span className="text-muted">Live Assets</span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2 lg:flex-nowrap lg:gap-2.5">
          <div
            role="tablist"
            aria-label="Execution mode"
            className="flex shrink-0 rounded-full border border-line bg-card p-0.5 text-xs font-medium"
          >
            <button
              role="tab"
              aria-selected={mode === "preview"}
              onClick={() => onMode("preview")}
              className={`whitespace-nowrap rounded-full px-2.5 py-1 transition ${
                mode === "preview" ? "bg-emerald/15 text-emerald" : "text-muted hover:text-ink"
              }`}
            >
              Preview Mode
            </button>
            <button
              role="tab"
              aria-selected={mode === "live"}
              onClick={() => onMode("live")}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 transition ${
                mode === "live" ? "bg-crimson/15 text-crimson" : "text-muted hover:text-ink"
              }`}
              title={liveConfigured === false ? "Live keys not configured on this server" : "Real mainnet"}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  mode === "live" ? "bg-crimson" : "bg-faint"
                }`}
              />
              Live Mainnet
            </button>
          </div>

          <button
            onClick={onProof}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              proofVerified
                ? "border-emerald/50 bg-emerald/10 text-emerald shadow-[0_0_20px_-6px_rgba(16,185,129,0.65)] hover:bg-emerald/20"
                : "border-line-2 bg-card font-medium text-ink hover:border-emerald/50 hover:bg-card-2"
            }`}
          >
            {proofVerified ? (
              <BadgeCheck size={14} className="text-emerald" />
            ) : (
              <ShieldCheck size={14} className="text-emerald" />
            )}
            <span className="hidden sm:inline">
              {proofVerified ? "Verified Mainnet Proof" : "Mainnet Proof"}
            </span>
            <span className="sm:hidden">Proof</span>
          </button>

          <button
            onClick={onFreeze}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              frozen
                ? "border-crimson bg-crimson text-white ring-pulse"
                : "border-crimson/50 bg-crimson/10 text-crimson hover:bg-crimson/20"
            }`}
            style={{ ["--ring" as string]: "rgba(239,68,68,0.55)" }}
          >
            <OctagonAlert size={14} />
            {frozen ? "FROZEN · Manage" : "Emergency Freeze"}
          </button>
        </div>
      </div>
    </header>
  );
}
