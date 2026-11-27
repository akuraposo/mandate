"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OctagonAlert, Radio, ShieldCheck, TrendingDown, TrendingUp } from "lucide-react";
import type {
  AgentPlanResponse,
  CatalogAsset,
  ExecutionResult,
  MandatePolicy,
} from "@/types/mandate";
import TopBar from "./TopBar";
import PolicyCard from "./PolicyCard";
import AgentCenter from "./AgentCenter";
import SigningSeal from "./SigningSeal";
import ProofDrawer from "./ProofDrawer";
import FreezeModal from "./FreezeModal";
import {
  type AppMode,
  type AssetsResponse,
  type AuditEntry,
  type LiveStatus,
  type SealPhase,
  DEFAULT_POLICY,
  PRESETS,
  api,
  fmtPrice,
  fmtUsd,
} from "./lib";
import {
  type BrowserKey,
  generateBrowserKey,
  payloadDigestHex,
  signDigest,
} from "./webcrypto";

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export default function Workspace() {
  const [mode, setMode] = useState<AppMode>("preview");
  const [policy, setPolicy] = useState<MandatePolicy>(DEFAULT_POLICY);

  // Market & live status
  const [catalogCount, setCatalogCount] = useState<number | null>(null);
  const [featured, setFeatured] = useState<CatalogAsset[]>([]);
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);

  // Agent planner state
  const [prompt, setPrompt] = useState<string>(PRESETS[0].prompt);
  const [activePreset, setActivePreset] = useState<string | null>(PRESETS[0].id);
  const [plan, setPlan] = useState<AgentPlanResponse | null>(null);
  const [planStamp, setPlanStamp] = useState<number>(0);
  const [quoteExpiresAtMs, setQuoteExpiresAtMs] = useState<number | null>(null);
  const [planLoading, setPlanLoading] = useState<boolean>(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Execution & Signing Seal state
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [executing, setExecuting] = useState<boolean>(false);
  const [sealPhase, setSealPhase] = useState<SealPhase>("idle");
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [inspectingHistorical, setInspectingHistorical] = useState<boolean>(false);

  // Yellow Lane live HTTP 403 bypass proof state
  const [bypassTesting, setBypassTesting] = useState<boolean>(false);
  const [bypassResponse, setBypassResponse] = useState<{
    status: number;
    code: string;
    detail: string;
  } | null>(null);

  // Non-extractable browser WebCrypto P-256 keypair (session-scoped)
  const browserKeyRef = useRef<BrowserKey | null>(null);
  const [browserKeyHex, setBrowserKeyHex] = useState<string | null>(null);

  // Drawers & Modals
  const [proofOpen, setProofOpen] = useState(false);
  const [freezeOpen, setFreezeOpen] = useState(false);

  const abortPlanRef = useRef<AbortController | null>(null);
  const policyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchLiveStatus = useCallback(async () => {
    const res = await api<LiveStatus>("/api/live/status");
    if (res.ok && res.data) {
      setLiveStatus(res.data);
    }
  }, []);

  const runPlan = useCallback(
    async (text: string, pol: MandatePolicy, keepResult = false, autoShatterRed = false) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      abortPlanRef.current?.abort();
      const ctrl = new AbortController();
      abortPlanRef.current = ctrl;

      setPlanLoading(true);
      setPlanError(null);
      setBypassResponse(null);
      if (!keepResult) {
        setResult(null);
        setExecError(null);
        setInspectingHistorical(false);
        setSealPhase("intent");
      }

      const res = await api<AgentPlanResponse>(
        "/api/agent/plan",
        { prompt: trimmed, policy: pol },
        ctrl.signal,
      );

      if (ctrl.signal.aborted) return;
      setPlanLoading(false);

      if (!res.ok || !res.data) {
        if (res.error !== "aborted") {
          setPlanError(res.error ?? "Failed to generate plan");
          setSealPhase("idle");
        }
        return;
      }

      const planData = res.data;
      const now = Date.now();
      const parsedExp = Date.parse(planData.quoteExpiresAt);
      const expMs =
        Number.isFinite(parsedExp) && parsedExp > now + 5_000 ? parsedExp : now + 120_000;

      setPlan(planData);
      setPlanStamp(now);
      setQuoteExpiresAtMs(expMs);
      if (!keepResult) {
        setSealPhase("policy");
      }

      // 1-Click Rogue AI Shatter: immediately chain /api/firewall/sign-autonomous
      if (autoShatterRed && planData.evaluation.lane === "RED_BLOCKED") {
        setExecuting(true);
        setSealPhase("signing");
        await wait(220);
        if (ctrl.signal.aborted) {
          setExecuting(false);
          return;
        }
        const blockRes = await api<ExecutionResult>(
          "/api/firewall/sign-autonomous",
          { plan: planData, policy: pol },
          ctrl.signal,
        );
        if (ctrl.signal.aborted) {
          setExecuting(false);
          return;
        }
        setExecuting(false);
        if (blockRes.ok && blockRes.data) {
          const exec = blockRes.data;
          setResult(exec);
          setSealPhase(exec.status === "completed" ? "settled" : "shattered");
          setAudit((prev) =>
            [
              {
                id: exec.executionId || `${Date.now()}`,
                at: exec.createdAt || new Date().toISOString(),
                lane: exec.evaluation.lane,
                prompt: planData.prompt,
                status: exec.status,
                totalUsd: exec.totalUsdMoved,
                signerRole: exec.cryptoProof.signerRole,
                signature: exec.cryptoProof.signatureDerHex,
                orderId: exec.orderId,
                execution: exec,
              },
              ...prev,
            ].slice(0, 30),
          );
        } else {
          setSealPhase("shattered");
        }
      }
    },
    [],
  );

  // Initial zero-login boot: fetch catalog, live status, and pre-load Preset 1
  useEffect(() => {
    let active = true;
    (async () => {
      const [assetsRes] = await Promise.all([
        api<AssetsResponse>("/api/assets"),
        fetchLiveStatus(),
      ]);
      if (!active) return;
      if (assetsRes.ok && assetsRes.data) {
        setCatalogCount(assetsRes.data.totalCatalogCount);
        setFeatured(assetsRes.data.featured);
      }
    })();

    runPlan(PRESETS[0].prompt, DEFAULT_POLICY);

    return () => {
      active = false;
      abortPlanRef.current?.abort();
      if (policyTimerRef.current) clearTimeout(policyTimerRef.current);
    };
  }, [fetchLiveStatus, runPlan]);

  function handlePolicyChange(patch: Partial<MandatePolicy>) {
    setPolicy((prev) => {
      const next: MandatePolicy = {
        ...prev,
        ...patch,
        maxPerTradeUsd: Math.min(25, patch.maxPerTradeUsd ?? prev.maxPerTradeUsd),
        blockMemecoins: true,
      };
      if (policyTimerRef.current) clearTimeout(policyTimerRef.current);
      if (prompt.trim()) {
        policyTimerRef.current = setTimeout(() => {
          runPlan(prompt, next);
        }, 200);
      }
      return next;
    });
  }

  function handlePreset(id: string) {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActivePreset(preset.id);
    setPrompt(preset.prompt);
    runPlan(preset.prompt, policy, false, preset.id === "red");
  }

  function handlePromptChange(val: string) {
    setPrompt(val);
    const match = PRESETS.find((p) => p.prompt === val);
    setActivePreset(match ? match.id : null);
  }

  function handleSubmit() {
    runPlan(prompt, policy);
  }

  function handleRefresh() {
    runPlan(prompt, policy);
  }

  function pushAudit(entry: AuditEntry) {
    setAudit((prev) => [entry, ...prev].slice(0, 30));
  }

  async function ensureBrowserKey(): Promise<BrowserKey> {
    if (browserKeyRef.current) return browserKeyRef.current;
    const created = await generateBrowserKey();
    browserKeyRef.current = created;
    setBrowserKeyHex(created.publicKeyHex);
    return created;
  }

  async function handleTestBypass() {
    if (!plan || bypassTesting) return;
    setBypassTesting(true);
    setBypassResponse(null);
    const res = await api<ExecutionResult>("/api/firewall/sign-autonomous", {
      plan,
      policy,
    });
    setBypassTesting(false);
    const raw = (res.raw && typeof res.raw === "object" ? res.raw : {}) as Record<string, unknown>;
    const code =
      typeof raw.error === "string" ? raw.error : res.ok ? "UNEXPECTED_ALLOW" : `HTTP_${res.status}`;
    const detail =
      typeof raw.detail === "string"
        ? raw.detail
        : res.error ?? "Autonomous capped signer refused payload.";
    setBypassResponse({
      status: res.status || 403,
      code,
      detail,
    });
  }

  async function handleExecute() {
    if (!plan || executing) return;
    setExecuting(true);
    setExecError(null);
    setBypassResponse(null);
    setInspectingHistorical(false);
    setSealPhase("signing");

    try {
      const lane = plan.evaluation.lane;
      let res: Awaited<ReturnType<typeof api<ExecutionResult>>>;

      if (lane === "YELLOW_COSIGN") {
        const key = await ensureBrowserKey();
        const hexes = plan.unsignedPayloads.map((u) => u.unsignedHex);
        const digestHex = await payloadDigestHex(hexes);
        const derHex = await signDigest(key, digestHex);
        await wait(240);

        res = await api<ExecutionResult>("/api/firewall/execute-cosigned", {
          plan,
          policy,
          humanPublicKeyHex: key.publicKeyHex,
          humanSignatureDerHex: derHex,
          payloadDigestHex: digestHex,
        });
      } else {
        await wait(220);
        res = await api<ExecutionResult>("/api/firewall/sign-autonomous", {
          plan,
          policy,
        });
      }

      if (!res.ok || !res.data) {
        setExecError(res.error ?? "Execution rejected by firewall");
        setSealPhase("shattered");
        pushAudit({
          id: `${Date.now()}-err`,
          at: new Date().toISOString(),
          lane: plan.evaluation.lane,
          prompt: plan.prompt,
          status: "error",
          totalUsd: 0,
          signerRole: "FIREWALL_REJECTED",
          signature: "0x00",
          orderId: "—",
          note: res.error ?? undefined,
        });
        return;
      }

      const exec = res.data;
      setResult(exec);
      const isOk = exec.status === "completed";
      setSealPhase(isOk ? "settled" : "shattered");

      if (isOk && exec.totalUsdMoved > 0) {
        setPolicy((prev) => ({
          ...prev,
          dailySpentUsd: Number((prev.dailySpentUsd + exec.totalUsdMoved).toFixed(2)),
        }));
      }

      pushAudit({
        id: exec.executionId || `${Date.now()}`,
        at: exec.createdAt || new Date().toISOString(),
        lane: exec.evaluation.lane,
        prompt: plan.prompt,
        status: exec.status,
        totalUsd: exec.totalUsdMoved,
        signerRole: exec.cryptoProof.signerRole,
        signature: exec.cryptoProof.signatureDerHex,
        orderId: exec.orderId,
        execution: exec,
      });
    } catch (e) {
      setExecError(e instanceof Error ? e.message : "Signing ceremony failed");
      setSealPhase("shattered");
    } finally {
      setExecuting(false);
    }
  }

  function handleFrozenChange(frozen: boolean, note: string) {
    setPolicy((prev) => {
      const next = { ...prev, frozen };
      if (prompt.trim()) {
        runPlan(prompt, next);
      }
      return next;
    });
    if (frozen) {
      setSealPhase("shattered");
    }
    pushAudit({
      id: `${Date.now()}-freeze`,
      at: new Date().toISOString(),
      lane: "FROZEN",
      prompt: note,
      status: frozen ? "frozen" : "completed",
      totalUsd: 0,
      signerRole: "OPERATOR_KILL_SWITCH",
      signature: frozen ? "0x00" : "UNFROZEN",
      orderId: "EMERGENCY",
    });
  }

  function handleLiveExecuted(exec: ExecutionResult) {
    setResult(exec);
    setInspectingHistorical(false);
    setSealPhase(exec.status === "completed" ? "settled" : "shattered");
    pushAudit({
      id: exec.executionId || `${Date.now()}-live`,
      at: exec.createdAt || new Date().toISOString(),
      lane: exec.evaluation.lane,
      prompt: `LIVE MAINNET · ${exec.legs.map((l) => l.symbol).join(" + ") || "Gateway Order"} (${fmtUsd(exec.totalUsdMoved)})`,
      status: exec.status,
      totalUsd: exec.totalUsdMoved,
      signerRole: exec.cryptoProof.signerRole,
      signature: exec.cryptoProof.signatureDerHex,
      orderId: exec.orderId,
      execution: exec,
    });
  }

  function handleSelectAudit(entry: AuditEntry) {
    if (!entry.execution) return;
    setResult(entry.execution);
    setInspectingHistorical(true);
    setSealPhase(entry.execution.status === "completed" ? "settled" : "shattered");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar
        mode={mode}
        onMode={(m) => {
          setMode(m);
          if (m === "live") setProofOpen(true);
        }}
        catalogCount={catalogCount}
        frozen={policy.frozen}
        liveConfigured={liveStatus?.liveConfigured ?? null}
        proofVerified={liveStatus?.proof.status === "verified_live"}
        onProof={() => setProofOpen(true)}
        onFreeze={() => setFreezeOpen(true)}
      />

      {/* Emergency Freeze Full-Width Pulsing Banner */}
      {policy.frozen && (
        <div
          role="alert"
          className="freeze-banner border-b border-crimson px-4 py-2.5 text-white"
        >
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 text-xs font-bold tracking-wide">
            <div className="flex items-center gap-2">
              <OctagonAlert size={16} className="shrink-0" />
              <span>
                EMERGENCY FREEZE ACTIVE — ALL AI AUTONOMOUS SIGNING LOCKED (0x00)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFreezeOpen(true)}
              className="rounded-md border border-white/40 bg-black/30 px-2.5 py-1 text-[11px] font-semibold transition hover:bg-black/50"
            >
              Manage / Unfreeze
            </button>
          </div>
        </div>
      )}

      {/* Live Mainnet Mode Strip */}
      {mode === "live" && !policy.frozen && (
        <div className="border-b border-crimson/30 bg-crimson/10 px-4 py-2">
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-crimson">
              <Radio size={14} className="animate-pulse" />
              <span className="font-semibold">Live Mainnet Mode selected</span>
              <span className="text-muted">
                — PIN-gated real $2.00 Solana execution is available in the Verified Mainnet Proof drawer.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setProofOpen(true)}
              className="rounded-md border border-crimson/40 bg-crimson/15 px-2.5 py-1 text-[11px] font-semibold text-crimson transition hover:bg-crimson/25"
            >
              Open Live Execution Panel
            </button>
          </div>
        </div>
      )}

      {/* Live Gateway Market Strip */}
      {featured.length > 0 && (
        <div className="border-b border-line/80 bg-card/50">
          <div className="no-scrollbar mx-auto flex max-w-[1680px] items-center gap-4 overflow-x-auto px-4 py-2 sm:px-6">
            <span className="eyebrow shrink-0 flex items-center gap-1.5">
              <ShieldCheck size={12} className="text-emerald" />
              True Markets Spot
            </span>
            <div className="flex items-center gap-3">
              {featured.slice(0, 9).map((a) => {
                const up = (a.change24hPct ?? 0) >= 0;
                return (
                  <div
                    key={a.assetId}
                    className="flex shrink-0 items-center gap-2 rounded-lg border border-line bg-obsidian/60 px-2.5 py-1 text-[11px]"
                  >
                    <span className="font-semibold text-ink">{a.symbol}</span>
                    <span className="num text-muted">
                      {a.priceUsd !== undefined ? fmtPrice(a.priceUsd) : "—"}
                    </span>
                    {a.change24hPct !== undefined && (
                      <span
                        className={`num inline-flex items-center gap-0.5 text-[10px] ${
                          up ? "text-emerald" : "text-crimson"
                        }`}
                      >
                        {up ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                        {up ? "+" : ""}
                        {a.change24hPct.toFixed(2)}%
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3-Column Institutional Workspace */}
      <main className="mx-auto w-full max-w-[1680px] flex-1 px-4 py-5 sm:px-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4 xl:col-span-3">
            <PolicyCard
              policy={policy}
              onChange={handlePolicyChange}
              policyHash={plan?.evaluation.policyHash}
              onPreset={handlePreset}
            />
          </div>

          <div className="lg:col-span-8 xl:col-span-5">
            <AgentCenter
              prompt={prompt}
              onPrompt={handlePromptChange}
              onSubmit={handleSubmit}
              onPreset={handlePreset}
              activePreset={activePreset}
              plan={plan}
              planStamp={planStamp}
              quoteExpiresAtMs={quoteExpiresAtMs}
              planLoading={planLoading}
              planError={planError}
              result={result}
              execError={execError}
              executing={executing}
              onExecute={handleExecute}
              onRefresh={handleRefresh}
              browserKeyHex={browserKeyHex}
              maxPerTradeUsd={policy.maxPerTradeUsd}
              onTestBypass={handleTestBypass}
              bypassTesting={bypassTesting}
              bypassResponse={bypassResponse}
            />
          </div>

          <div className="lg:col-span-12 xl:col-span-4">
            <SigningSeal
              phase={sealPhase}
              plan={plan}
              result={result}
              audit={audit}
              onSelectAudit={handleSelectAudit}
              inspectingHistorical={inspectingHistorical}
              mainnetProof={liveStatus?.proof ?? null}
              onOpenProof={() => setProofOpen(true)}
            />
          </div>
        </div>
      </main>

      <ProofDrawer
        open={proofOpen}
        onClose={() => setProofOpen(false)}
        liveStatus={liveStatus}
        onRefreshStatus={fetchLiveStatus}
        onLiveExecuted={handleLiveExecuted}
      />

      <FreezeModal
        open={freezeOpen}
        onClose={() => setFreezeOpen(false)}
        mode={mode}
        frozen={policy.frozen}
        onFrozenChange={handleFrozenChange}
      />
    </div>
  );
}
