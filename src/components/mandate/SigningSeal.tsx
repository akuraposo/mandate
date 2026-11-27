"use client";

import { useEffect, useState } from "react";
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Fingerprint,
  History,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  XCircle,
  Zap,
} from "lucide-react";
import type { AgentPlanResponse, ExecutionResult, MainnetProofRecord } from "@/types/mandate";
import {
  type AuditEntry,
  type SealPhase,
  LANE,
  decodeStamp,
  fmtTime,
  fmtUsd,
  shortHash,
} from "./lib";
import { type VerifyOutcome, verifyDigestSignature } from "./webcrypto";

interface Props {
  phase: SealPhase;
  plan: AgentPlanResponse | null;
  result: ExecutionResult | null;
  audit: AuditEntry[];
  onSelectAudit?: (entry: AuditEntry) => void;
  inspectingHistorical?: boolean;
  mainnetProof?: MainnetProofRecord | null;
  onOpenProof?: () => void;
}

function CopyBtn({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
      className="inline-flex items-center gap-1 rounded border border-line-2 bg-card-2 px-1.5 py-0.5 text-[10px] text-muted transition hover:border-emerald/50 hover:text-ink"
      title={label ?? "Copy"}
    >
      {copied ? <Check size={10} className="text-emerald" /> : <Copy size={10} />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

const STEPS: { key: SealPhase; label: string; sub: string }[] = [
  { key: "intent", label: "AI Intent", sub: "Zero-key /api/agent/plan" },
  { key: "policy", label: "Policy Lock", sub: "Server firewall + policy_hash" },
  { key: "signing", label: "2-of-2 Key Ceremony", sub: "User P-256 + TM Enclave" },
  { key: "settled", label: "Settled", sub: "Turnkey X-Stamp verified" },
];

const PHASE_ORDER: Record<SealPhase, number> = {
  idle: -1,
  intent: 0,
  policy: 1,
  signing: 2,
  settled: 3,
  shattered: 1,
};

export default function SigningSeal({
  phase,
  plan,
  result,
  audit,
  onSelectAudit,
  inspectingHistorical = false,
  mainnetProof = null,
  onOpenProof,
}: Props) {
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyOutcome, setVerifyOutcome] = useState<VerifyOutcome | null>(null);

  const executionId = result?.executionId ?? null;
  useEffect(() => {
    setVerifyOutcome(null);
    setInspectorOpen(false);
  }, [executionId]);

  const proof = result?.cryptoProof ?? null;
  const isBlocked =
    phase === "shattered" ||
    result?.status === "blocked" ||
    proof?.signatureDerHex === "0x00" ||
    proof?.signerRole === "NONE_BLOCKED";
  const isHumanCosign = proof?.signerRole === "HUMAN_WEBCRYPTO_KEY";
  const isSettled = phase === "settled" && result?.status === "completed";
  const canVerify =
    Boolean(proof) &&
    !isBlocked &&
    Boolean(proof?.publicKeyHex) &&
    Boolean(proof?.rawPayload || proof?.payloadDigestHex) &&
    Boolean(proof?.signatureDerHex) &&
    proof?.signatureDerHex !== "0x00";

  const currentIdx = PHASE_ORDER[phase];
  const decodedStamp = proof ? decodeStamp(proof.stampHeaderB64Url) : null;

  async function handleVerify() {
    if (!proof || !canVerify) return;
    setVerifying(true);
    const out = await verifyDigestSignature(
      proof.publicKeyHex,
      proof.payloadDigestHex,
      proof.signatureDerHex,
      proof.rawPayload,
    );
    setVerifyOutcome(out);
    setVerifying(false);
  }

  return (
    <section aria-label="Cryptographic signing seal and audit trail" className="flex flex-col gap-4">
      {/* 2-of-2 Signing Seal Card */}
      <div
        className={`panel relative overflow-hidden p-5 transition-colors duration-300 ${
          isBlocked
            ? "border-crimson/60 bg-gradient-to-b from-crimson/10 via-card to-card"
            : isSettled
              ? "border-emerald/50 bg-gradient-to-b from-emerald/10 via-card to-card"
              : phase === "signing"
                ? "border-amber/50"
                : ""
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="eyebrow">Cryptographic Signing Seal</div>
              {inspectingHistorical && (
                <span className="rounded-full border border-line-2 bg-obsidian/80 px-2 py-0.5 text-[9.5px] font-medium text-muted">
                  Inspecting historical receipt
                </span>
              )}
            </div>
            <div className="mt-0.5 text-sm font-semibold">
              {isBlocked
                ? "Firewall Shattered · 0x00 Refusal"
                : isSettled
                  ? isHumanCosign
                    ? "2-of-2 Human Co-Sign Sealed"
                    : "Autonomous Guardrail Sealed"
                  : phase === "signing"
                    ? "Executing P-256 Ceremony…"
                    : "Awaiting Execution"}
            </div>
          </div>
          <span
            className={`num rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-wider ${
              isBlocked
                ? "border-crimson/50 bg-crimson/15 text-crimson"
                : isSettled
                  ? "border-emerald/50 bg-emerald/15 text-emerald"
                  : phase === "signing"
                    ? "border-amber/50 bg-amber/15 text-amber"
                    : "border-line-2 bg-obsidian text-muted"
            }`}
          >
            {isBlocked
              ? "0x00 BLOCKED"
              : isSettled
                ? "P-256 SEALED"
                : phase === "signing"
                  ? "SIGNING"
                  : "STANDBY"}
          </span>
        </div>

        {/* Visual Emblem */}
        <div className="my-4 flex flex-col items-center">
          <div
            key={`${phase}-${executionId ?? "none"}`}
            className={`relative flex h-24 w-24 items-center justify-center rounded-full border-2 transition-all duration-500 ${
              isBlocked
                ? "shatter border-crimson bg-crimson/15 text-crimson shadow-[0_0_40px_-8px_rgba(239,68,68,0.85)]"
                : isSettled
                  ? "border-emerald bg-emerald/15 text-emerald shadow-[0_0_40px_-8px_rgba(16,185,129,0.8)]"
                  : phase === "signing"
                    ? "ring-pulse border-amber bg-amber/15 text-amber"
                    : "border-line-2 bg-obsidian/70 text-faint"
            }`}
            style={
              phase === "signing"
                ? { ["--ring" as string]: "rgba(245,158,11,0.55)" }
                : undefined
            }
          >
            {isBlocked ? (
              <ShieldOff size={38} strokeWidth={1.8} />
            ) : isSettled ? (
              isHumanCosign ? (
                <Fingerprint size={38} strokeWidth={1.8} />
              ) : (
                <ShieldCheck size={38} strokeWidth={1.8} />
              )
            ) : phase === "signing" ? (
              <KeyRound size={36} className="animate-pulse" />
            ) : (
              <Lock size={32} strokeWidth={1.6} />
            )}

            {/* Dual-key badge dots */}
            <span
              className={`absolute -left-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-full border text-[9px] font-bold ${
                isBlocked
                  ? "border-crimson bg-obsidian text-crimson"
                  : currentIdx >= 2
                    ? "border-emerald bg-obsidian text-emerald"
                    : "border-line-2 bg-obsidian text-faint"
              }`}
              title="Key 1: Policy / User WebCrypto P-256"
            >
              K1
            </span>
            <span
              className={`absolute -right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-full border text-[9px] font-bold ${
                isBlocked
                  ? "border-crimson bg-obsidian text-crimson"
                  : isSettled
                    ? "border-emerald bg-obsidian text-emerald"
                    : "border-line-2 bg-obsidian text-faint"
              }`}
              title="Key 2: True Markets Enclave Co-Sign"
            >
              TM
            </span>
          </div>

          {isBlocked && (
            <div className="shake mt-3 rounded-lg border border-crimson/40 bg-crimson/10 px-3 py-1.5 text-center">
              <div className="num text-[11px] font-bold tracking-wider text-crimson">
                SHATTERED · SIGNATURE 0x00 · $0.00 MOVED
              </div>
              <div className="text-[11px] text-crimson/80">
                Signer refused payload before enclave invocation
              </div>
            </div>
          )}

          {isSettled && result && (
            <div className="pop-in mt-3 flex flex-col items-center text-center">
              <div className="num text-xs font-semibold text-emerald">
                {isHumanCosign ? "USER P-256 + TM ENCLAVE VERIFIED" : "CAPPED AUTONOMOUS KEY + ENCLAVE"}
              </div>
              <div className="num mt-0.5 text-[11px] text-muted">
                Order {shortHash(result.orderId, 10, 6)} · {fmtUsd(result.totalUsdMoved)}
              </div>
              <span className="num mt-2 inline-flex items-center gap-1 rounded-full border border-emerald/40 bg-emerald/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald">
                <Zap size={10} />
                Gas Sponsored by True Markets ($0.00)
              </span>
            </div>
          )}
        </div>

        {/* 4-Stage Ceremony Pipeline */}
        <ol className="mt-4 space-y-2">
          {STEPS.map((step, idx) => {
            const failedHere = isBlocked && idx === 1;
            const abortedAfter = isBlocked && idx > 1;
            const passed = !abortedAfter && !failedHere && currentIdx >= idx && phase !== "idle";
            const active = !isBlocked && currentIdx === idx && phase !== "settled" && phase !== "idle";

            return (
              <li
                key={step.key}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-xs transition-all duration-300 ${
                  failedHere
                    ? "border-crimson/50 bg-crimson/15 text-crimson"
                    : abortedAfter
                      ? "border-line/60 bg-obsidian/30 text-faint opacity-50"
                      : passed
                        ? "border-emerald/30 bg-emerald/5 text-ink"
                        : active
                          ? "border-amber/40 bg-amber/10 text-amber"
                          : "border-line bg-obsidian/40 text-muted"
                }`}
              >
                <span className="shrink-0">
                  {failedHere ? (
                    <XCircle size={15} className="text-crimson" />
                  ) : passed ? (
                    <CheckCircle2 size={15} className="text-emerald" />
                  ) : (
                    <span className="num inline-flex h-4 w-4 items-center justify-center rounded-full border border-current text-[10px]">
                      {idx + 1}
                    </span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold leading-tight">
                    {step.label}
                    {failedHere ? " — VIOLATION" : ""}
                  </div>
                  <div className="truncate text-[10.5px] opacity-75">
                    {step.key === "signing" && isHumanCosign
                      ? "Browser WebCrypto P-256 + TM Enclave"
                      : step.key === "signing" && !isHumanCosign && isSettled
                        ? "Capped Autonomous P-256 + TM Enclave"
                        : step.sub}
                  </div>
                </div>
                <span className="num text-[10px] font-bold uppercase tracking-wider">
                  {failedHere ? "BLOCKED" : abortedAfter ? "SKIPPED" : passed ? "OK" : active ? "LIVE" : "—"}
                </span>
              </li>
            );
          })}
        </ol>

        {/* 1-Click Browser WebCrypto Verification Button */}
        {proof && (
          <div className="mt-4 space-y-2.5">
            {canVerify ? (
              <>
                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={verifying}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald/50 bg-emerald/15 px-3.5 py-2.5 text-xs font-bold text-emerald transition hover:bg-emerald/25 disabled:opacity-60"
                >
                  <Sparkles size={14} />
                  {verifying ? "Running crypto.subtle.verify…" : "Verify Signature Cryptographically"}
                </button>

                {verifyOutcome && (
                  <div
                    className={`pop-in flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                      verifyOutcome.ok
                        ? "border-emerald/60 bg-emerald/15 text-emerald"
                        : "border-crimson/60 bg-crimson/15 text-crimson"
                    }`}
                  >
                    {verifyOutcome.ok ? (
                      <BadgeCheck size={18} className="shrink-0" />
                    ) : (
                      <ShieldAlert size={18} className="shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="num font-bold tracking-wide">
                        {verifyOutcome.ok
                          ? "CRYPTOGRAPHICALLY VERIFIED"
                          : "SIGNATURE VERIFICATION FAILED"}
                      </div>
                      <div className="num text-[10.5px] opacity-85">
                        {verifyOutcome.ok
                          ? `WebCrypto ECDSA P-256 / SHA-256 valid in ${verifyOutcome.ms.toFixed(1)} ms`
                          : verifyOutcome.error ?? "Signature did not match public key"}
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-crimson/40 bg-crimson/10 px-3 py-2.5 text-xs text-crimson">
                <ShieldOff size={15} className="shrink-0" />
                <div>
                  <div className="num font-bold">NO SIGNATURE MINTED (0x00)</div>
                  <div className="text-[11px] opacity-85">
                    Nothing to verify — firewall blocked before signing key access.
                  </div>
                </div>
              </div>
            )}

            {result?.solscanUrl && (
              <a
                href={result.solscanUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-line-2 bg-card-2 px-3 py-2 text-xs font-medium text-emerald transition hover:border-emerald/50"
              >
                View Real Settlement on Solscan <ExternalLink size={12} />
              </a>
            )}
          </div>
        )}

        {/* Expandable Turnkey X-Stamp & DER Signature Inspector */}
        {proof && (
          <div className="mt-4 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              className="flex w-full items-center justify-between text-left text-xs font-semibold text-muted transition hover:text-ink"
            >
              <span>Turnkey X-Stamp &amp; DER Signature Inspector</span>
              {inspectorOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {inspectorOpen && (
              <div className="fade-up mt-3 space-y-2.5 text-[11px]">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                    <div className="eyebrow">Scheme</div>
                    <div className="num mt-0.5 text-ink" title={proof.scheme}>
                      {proof.scheme.replace("SIGNATURE_SCHEME_", "")}
                    </div>
                  </div>
                  <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                    <div className="eyebrow">Signer Role</div>
                    <div
                      className={`num mt-0.5 break-words font-semibold ${
                        isBlocked ? "text-crimson" : isHumanCosign ? "text-amber" : "text-emerald"
                      }`}
                    >
                      {proof.signerRole}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">DER Signature (hex)</span>
                    {!isBlocked && proof.signatureDerHex !== "0x00" && (
                      <CopyBtn value={proof.signatureDerHex} label="Copy DER hex" />
                    )}
                  </div>
                  <div className={`hash text-[10.5px] ${isBlocked ? "font-bold text-crimson" : "text-emerald/90"}`}>
                    {proof.signatureDerHex}
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">Payload Digest (SHA-256)</span>
                    {proof.payloadDigestHex && <CopyBtn value={proof.payloadDigestHex} />}
                  </div>
                  <div className="hash text-[10.5px] text-ink/85">{proof.payloadDigestHex || "—"}</div>
                </div>

                {proof.rawPayload && (
                  <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="eyebrow">Signed Turnkey Raw Payload (UTF-8)</span>
                      <CopyBtn value={proof.rawPayload} />
                    </div>
                    <div className="hash max-h-20 overflow-y-auto text-[10px] text-muted">
                      {proof.rawPayload}
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">Signer Public Key (P-256 Uncompressed)</span>
                    {proof.publicKeyHex && <CopyBtn value={proof.publicKeyHex} />}
                  </div>
                  <div className="hash text-[10.5px] text-ink/85">{proof.publicKeyHex || "— (blocked)"}</div>
                </div>

                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">Policy Hash</span>
                    <CopyBtn value={proof.policyHash} />
                  </div>
                  <div className="hash text-[10.5px] text-ink/85">{proof.policyHash}</div>
                </div>

                <div className="rounded-lg border border-line bg-obsidian/60 p-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="eyebrow">Turnkey X-Stamp Header (base64url)</span>
                    {!isBlocked && proof.stampHeaderB64Url !== "BLOCKED" && (
                      <CopyBtn value={proof.stampHeaderB64Url} />
                    )}
                  </div>
                  <div className="hash max-h-20 overflow-y-auto text-[10px] text-muted">
                    {proof.stampHeaderB64Url}
                  </div>
                  {decodedStamp && (
                    <pre className="num mt-2 max-h-36 overflow-auto rounded border border-line bg-card p-2 text-[10px] text-emerald/85">
                      {decodedStamp}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {!proof && plan && (
          <div className="mt-4 rounded-xl border border-line bg-obsidian/40 px-3 py-2.5 text-[11px] text-muted">
            Policy hash bound to plan:{" "}
            <span className="hash text-ink/85">{shortHash(plan.evaluation.policyHash, 12, 8)}</span>
          </div>
        )}
      </div>

      {/* Session Audit Trail */}
      <div className="panel flex flex-col p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History size={14} className="text-muted" />
            <span className="eyebrow">Session Audit Trail</span>
          </div>
          <span className="num rounded-full border border-line-2 bg-obsidian px-2 py-0.5 text-[10px] text-muted">
            {audit.length} {audit.length === 1 ? "event" : "events"}
          </span>
        </div>

        {mainnetProof?.status === "verified_live" && (
          <div className="mb-3 rounded-xl border border-emerald/50 bg-emerald/10 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="num inline-flex items-center gap-1.5 font-bold tracking-wide text-emerald">
                <BadgeCheck size={14} className="shrink-0" />
                VERIFIED MAINNET · {fmtUsd(mainnetProof.amountUsd)} →{" "}
                {(() => {
                  const num = Number.parseFloat(mainnetProof.filledQty);
                  const qtyStr = Number.isFinite(num)
                    ? num.toFixed(4)
                    : mainnetProof.filledQty.replace(/\s*[A-Za-z]+$/, "");
                  return `${qtyStr} ${mainnetProof.assetSymbol}`;
                })()}
              </span>
            </div>
            <div className="num mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-ink/80">
              <span>Solana Mainnet</span>
              <span className="text-faint">·</span>
              <span className="text-emerald">Gas Sponsored ($0.00)</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              {mainnetProof.solscanUrl && (
                <a
                  href={mainnetProof.solscanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald/50 bg-obsidian/70 px-2.5 py-1 text-[10.5px] font-semibold text-emerald transition hover:bg-emerald/20"
                >
                  Solscan Tx <ExternalLink size={10} />
                </a>
              )}
              {onOpenProof && (
                <button
                  type="button"
                  onClick={onOpenProof}
                  className="rounded-lg border border-line-2 bg-obsidian/60 px-2.5 py-1 text-[10.5px] font-medium text-muted transition hover:border-emerald/40 hover:text-ink"
                >
                  Inspect Proof
                </button>
              )}
            </div>
          </div>
        )}

        {audit.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-faint">
            Executed trades, blocked rogue attacks, and freeze events appear here with cryptographic receipts.
          </div>
        ) : (
          <ul className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
            {audit.map((entry) => {
              const isFreeze = entry.lane === "FROZEN";
              const st = entry.lane === "FROZEN" ? LANE.RED_BLOCKED : LANE[entry.lane];
              const selectable = Boolean(entry.execution && onSelectAudit);
              const selected = Boolean(result && entry.execution && result.executionId === entry.execution.executionId);
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    disabled={!selectable}
                    onClick={() => selectable && onSelectAudit?.(entry)}
                    className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                      selected
                        ? "border-emerald/50 bg-emerald/10"
                        : "border-line bg-obsidian/40 hover:border-line-2"
                    } ${selectable ? "cursor-pointer" : "cursor-default"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`num rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${st.border} ${st.bg} ${st.text}`}
                      >
                        {isFreeze ? "FREEZE" : st.label}
                      </span>
                      <span className="num text-[10.5px] text-faint">{fmtTime(entry.at)}</span>
                    </div>
                    <div className="mt-1.5 truncate font-medium text-ink/90">{entry.prompt}</div>
                    <div className="num mt-1 flex items-center justify-between text-[10.5px] text-muted">
                      <span>{entry.signerRole}</span>
                      <span className={entry.status === "completed" ? "text-emerald" : "text-crimson"}>
                        {entry.status === "completed" ? fmtUsd(entry.totalUsd) : "$0.00 moved"}
                      </span>
                    </div>
                    <div className="hash mt-1 text-[10px] text-faint">
                      sig: {shortHash(entry.signature, 12, 8)} · ord: {shortHash(entry.orderId, 8, 6)}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
