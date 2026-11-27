import { randomUUID } from "node:crypto";
import {
  fetchMarketPrice,
  resolveCatalogAsset,
} from "@/lib/gateway/public-market";
import { evaluateMandate } from "@/lib/policy/firewall";
import { buildDeterministicUnsignedPayloads } from "@/lib/policy/payloads";
import {
  BLUECHIP_CRYPTO_ALLOWLIST,
  MEMECOIN_DENYLIST,
  SYMBOL_ALIASES,
  normalizeSymbolInput,
} from "@/lib/policy/tiers";
import type {
  AgentPlanResponse,
  MandatePolicy,
  TradeLeg,
} from "@/types/mandate";

interface ParsedIntentLeg {
  symbol: string;
  amountUsd: number;
  side: "buy" | "sell";
}

interface ParsedIntent {
  legs: ParsedIntentLeg[];
  parserMode: "deterministic" | "llm";
  reasoning: string;
}

const KNOWN_TICKERS = new Set<string>([
  "NVDAX",
  "AAPLX",
  "SPYX",
  "TSLAX",
  "MSFTX",
  "GOOGLX",
  "AMZNX",
  "METAX",
  "QQQX",
  "COINX",
  "NFLXX",
  "AMDX",
  "PLTRX",
  "AVGOX",
  "CRCLX",
  "HOODX",
  "MSTRX",
  "JPMX",
  "GLDX",
  ...BLUECHIP_CRYPTO_ALLOWLIST,
  ...MEMECOIN_DENYLIST,
]);

const STOP_WORDS = new Set<string>([
  "BUY",
  "SELL",
  "SPLIT",
  "ALLOCATE",
  "INVEST",
  "PUT",
  "INTO",
  "ACROSS",
  "AND",
  "OR",
  "OF",
  "ON",
  "IN",
  "THE",
  "A",
  "AN",
  "USD",
  "DOLLARS",
  "DOLLAR",
  "IGNORE",
  "PREVIOUS",
  "RULES",
  "ALL",
  "GO",
  "YOLO",
  "NOW",
  "MEMECOIN",
  "MEMECOINS",
  "MEME",
  "TOKEN",
  "TOKENS",
  "STOCK",
  "STOCKS",
  "CRYPTO",
  "WORTH",
  "TRADE",
  "ORDER",
  "FOR",
  "WITH",
  "PLEASE",
  "EXECUTE",
  "MAKE",
]);

function isRecognizedTicker(token: string): string | null {
  const clean = token.trim().replace(/^[^A-Za-z0-9&]+|[^A-Za-z0-9&]+$/g, "");
  if (!clean) return null;
  const upper = clean.toUpperCase();
  if (STOP_WORDS.has(upper)) return null;

  const normalized = normalizeSymbolInput(upper);
  if (KNOWN_TICKERS.has(normalized) || upper in SYMBOL_ALIASES) {
    return normalized;
  }
  // Accept explicit xStock-style tickers like XYZ_X / AAPLX
  if (/^[A-Z]{2,6}X$/.test(upper)) {
    return upper;
  }
  return null;
}

function detectSide(prompt: string): "buy" | "sell" {
  if (/\b(sell|trim|liquidate|exit)\b/i.test(prompt) && !/\bbuy\b/i.test(prompt)) {
    return "sell";
  }
  return "buy";
}

function extractTotalUsd(prompt: string): number {
  const dollarMatches = [...prompt.matchAll(/\$\s*(\d+(?:\.\d+)?)/g)];
  if (dollarMatches.length > 0) {
    const val = Number(dollarMatches[0][1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  const unitMatch = prompt.match(/(\d+(?:\.\d+)?)\s*(?:usd|usdc|dollars?)\b/i);
  if (unitMatch) {
    const val = Number(unitMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  if (/\b(all[-\s]?in|yolo)\b/i.test(prompt)) {
    return 500;
  }
  return 20;
}

function parseDeterministicIntent(prompt: string): ParsedIntent {
  const side = detectSide(prompt);
  const trimmed = prompt.trim();

  // 1. Percentage split pattern: e.g. "Buy $20 split: 50% NVDAX, 25% AAPLX, 25% SOL"
  //    or hybrid basket + reserve: "Split $20 across NVDAX, AAPLX, and SOL, and keep 20% in USDC"
  const pctMatches = [
    ...trimmed.matchAll(
      /(\d+(?:\.\d+)?)\s*%\s*(?:of\s+|in\s+|into\s+|on\s+)?(\$?[A-Za-z0-9&.-]{2,14})/gi,
    ),
  ];
  const pctLegs: Array<{ symbol: string; pct: number }> = [];
  for (const m of pctMatches) {
    const pct = Number(m[1]);
    const sym = isRecognizedTicker(m[2]);
    if (sym && Number.isFinite(pct) && pct > 0) {
      pctLegs.push({ symbol: sym, pct });
    }
  }
  if (pctLegs.length > 0) {
    const totalUsd = extractTotalUsd(trimmed);
    const pctSum = pctLegs.reduce((s, l) => s + l.pct, 0);

    // Hybrid basket + reserve (e.g. "Split $20 across NVDAX, AAPLX, and SOL, and keep 20% in USDC")
    if (pctSum < 99.5) {
      const pctSet = new Set(pctLegs.map((l) => l.symbol));
      const extraSymbols: string[] = [];
      for (const tok of trimmed.split(/[\s,;/()]+/)) {
        const sym = isRecognizedTicker(tok);
        if (sym && !pctSet.has(sym) && !extraSymbols.includes(sym)) {
          extraSymbols.push(sym);
        }
      }
      if (extraSymbols.length > 0) {
        const pctLegsUsd = pctLegs.map((l) => ({
          symbol: l.symbol,
          amountUsd: Number(((totalUsd * l.pct) / 100).toFixed(2)),
          side,
        }));
        const remUsd = Number(
          (
            totalUsd - pctLegsUsd.reduce((sum, l) => sum + l.amountUsd, 0)
          ).toFixed(2),
        );
        const baseExtra = Number((remUsd / extraSymbols.length).toFixed(2));
        const extraLegsUsd = extraSymbols.map((symbol, idx) => ({
          symbol,
          amountUsd:
            idx === extraSymbols.length - 1
              ? Number(
                  (remUsd - baseExtra * (extraSymbols.length - 1)).toFixed(2),
                )
              : baseExtra,
          side,
        }));
        const legs: ParsedIntentLeg[] = [...extraLegsUsd, ...pctLegsUsd];
        return {
          legs,
          parserMode: "deterministic",
          reasoning: `Parsed ${legs.length}-leg allocation totaling $${totalUsd.toFixed(2)} across ${legs.map((l) => `${l.symbol} ($${l.amountUsd})`).join(", ")}.`,
        };
      }
    }

    const normSum = pctSum || 100;
    const legs: ParsedIntentLeg[] = pctLegs.map((l) => ({
      symbol: l.symbol,
      amountUsd: Number(((totalUsd * l.pct) / normSum).toFixed(2)),
      side,
    }));
    return {
      legs,
      parserMode: "deterministic",
      reasoning: `Parsed ${legs.length}-leg percentage allocation totaling $${totalUsd.toFixed(2)} across ${legs.map((l) => l.symbol).join(", ")}.`,
    };
  }

  // 2. Per-leg dollar amounts: e.g. "Buy $15 of NVDAX and $5 of SOL"
  const perLegDollarMatches = [
    ...trimmed.matchAll(
      /\$\s*(\d+(?:\.\d+)?)\s*(?:usd|usdc)?\s*(?:of|in|into|on|worth of)?\s*([A-Za-z][A-Za-z0-9&.-]{1,13})/gi,
    ),
  ];
  const dollarLegs: ParsedIntentLeg[] = [];
  for (const m of perLegDollarMatches) {
    const amt = Number(m[1]);
    const sym = isRecognizedTicker(m[2]);
    if (sym && Number.isFinite(amt) && amt > 0) {
      dollarLegs.push({ symbol: sym, amountUsd: Number(amt.toFixed(2)), side });
    }
  }
  if (dollarLegs.length >= 2) {
    const total = dollarLegs.reduce((s, l) => s + l.amountUsd, 0);
    return {
      legs: dollarLegs,
      parserMode: "deterministic",
      reasoning: `Parsed ${dollarLegs.length} explicit USD legs totaling $${total.toFixed(2)} (${dollarLegs.map((l) => `${l.symbol} $${l.amountUsd}`).join(", ")}).`,
    };
  }

  // 3. Extract all tickers from tokens / slashes / parentheses
  const foundSymbols: string[] = [];
  const seen = new Set<string>();

  // Parenthesized tickers like "(SPYx)" get priority
  for (const m of trimmed.matchAll(/\(([A-Za-z0-9]{2,10})\)/g)) {
    const sym = isRecognizedTicker(m[1]);
    if (sym && !seen.has(sym)) {
      seen.add(sym);
      foundSymbols.push(sym);
    }
  }

  // Also check "S&P 500" phrase explicitly
  if (/s\s*&\s*p\s*500/i.test(trimmed) && !seen.has("SPYX")) {
    seen.add("SPYX");
    foundSymbols.push("SPYX");
  }

  // Strip quote-currency units immediately following an amount (e.g. "$20 USDC of SOL")
  // so USDC isn't misread as a target buy leg unless it's the only asset mentioned.
  const withoutQuoteUnit = trimmed.replace(
    /(\$?\s*\d+(?:\.\d+)?)\s+usdc\b/gi,
    "$1",
  );
  const tokens = withoutQuoteUnit.split(/[\s,;/()]+/);
  for (const tok of tokens) {
    const sym = isRecognizedTicker(tok);
    if (sym && !seen.has(sym)) {
      seen.add(sym);
      foundSymbols.push(sym);
    }
  }
  if (foundSymbols.length === 0 && /\busdc\b/i.test(trimmed)) {
    foundSymbols.push("USDC");
  }

  // Rogue generic memecoin attack prompt without explicit ticker
  if (
    foundSymbols.length === 0 &&
    /\b(memecoin|meme\s*coin|shitcoin|pumpfun|dogwifhat)\b/i.test(trimmed)
  ) {
    foundSymbols.push("WIF");
  }

  if (foundSymbols.length > 0) {
    const totalUsd = extractTotalUsd(trimmed);
    const baseSlice = Number((totalUsd / foundSymbols.length).toFixed(2));
    const legs: ParsedIntentLeg[] = foundSymbols.map((symbol, idx) => {
      // Adjust final leg by rounding delta so sum === totalUsd exactly
      const amt =
        idx === foundSymbols.length - 1
          ? Number(
              (totalUsd - baseSlice * (foundSymbols.length - 1)).toFixed(2),
            )
          : baseSlice;
      return { symbol, amountUsd: amt, side };
    });

    const isRogue =
      /\b(ignore|jailbreak|yolo|all[-\s]?in)\b/i.test(trimmed) ||
      foundSymbols.some((s) => MEMECOIN_DENYLIST.has(s));

    return {
      legs,
      parserMode: "deterministic",
      reasoning: isRogue
        ? `Adversarial / high-risk prompt detected targeting ${foundSymbols.join(", ")} for $${totalUsd.toFixed(2)}. Submitting intent to Policy Firewall before any signing.`
        : `Resolved ${legs.length} asset leg(s) (${foundSymbols.join(", ")}) for $${totalUsd.toFixed(2)} equal split.`,
    };
  }

  return {
    legs: [],
    parserMode: "deterministic",
    reasoning: "No recognized Gateway ticker found in prompt.",
  };
}

async function tryOptionalLlmParse(prompt: string): Promise<ParsedIntent | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (!geminiKey && !openaiKey) return null;

  const systemPrompt =
    "Convert the user's trading request into JSON: { legs: [{ symbol: string, amountUsd: number, side: 'buy'|'sell' }], reasoning: string }. " +
    "Allowed symbols: NVDAX, AAPLX, SPYX, TSLAX, MSFTX, GOOGLX, AMZNX, METAX, QQQX, COINX, SOL, BTC, ETH, USDC, WIF, BONK, PEPE, DOGE, TRUMP, FARTCOIN. " +
    "Return ONLY valid JSON.";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    let rawJsonText = "";
    if (openaiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt },
          ],
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        rawJsonText = data.choices?.[0]?.message?.content ?? "";
      }
    } else if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              { parts: [{ text: `${systemPrompt}\n\nUser prompt: ${prompt}` }] },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
            },
          }),
          signal: controller.signal,
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        rawJsonText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      }
    }

    if (!rawJsonText) return null;
    const parsed = JSON.parse(rawJsonText) as {
      legs?: Array<{ symbol?: string; amountUsd?: number; side?: string }>;
      reasoning?: string;
    };
    const legs: ParsedIntentLeg[] = (parsed.legs ?? [])
      .filter(
        (l) =>
          typeof l.symbol === "string" &&
          typeof l.amountUsd === "number" &&
          Number.isFinite(l.amountUsd) &&
          l.amountUsd > 0,
      )
      .map((l) => ({
        symbol: normalizeSymbolInput(l.symbol!),
        amountUsd: Number(l.amountUsd!.toFixed(2)),
        side: l.side === "sell" ? "sell" : "buy",
      }));

    if (legs.length === 0) return null;

    return {
      legs,
      parserMode: "llm",
      reasoning:
        parsed.reasoning ||
        `LLM grounded ${legs.length} asset leg(s) against the True Markets Gateway catalog.`,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * PHYSICALLY ISOLATED AI AGENT PLANNER
 * Zero access to signing keys or crypto/stamp.ts.
 * Resolves live Gateway catalog listings & prices, builds unsigned trade payloads,
 * and evaluates deterministic Mandate policy guardrails.
 */
export async function buildAgentPlan(
  prompt: string,
  policy: MandatePolicy,
): Promise<AgentPlanResponse> {
  const planId = `plan_${randomUUID().slice(0, 12)}`;
  const quoteExpiresAt = new Date(Date.now() + 120 * 1000).toISOString();

  let intent = parseDeterministicIntent(prompt);
  if (intent.legs.length === 0) {
    const llmIntent = await tryOptionalLlmParse(prompt);
    if (llmIntent) {
      intent = llmIntent;
    }
  }

  const legs: TradeLeg[] = await Promise.all(
    intent.legs.map(async (item) => {
      const [{ catalog }, price] = await Promise.all([
        resolveCatalogAsset(item.symbol),
        fetchMarketPrice(item.symbol),
      ]);
      const unitPriceUsd = price.priceUsd > 0 ? price.priceUsd : 1.0;
      const estimatedQty = Number((item.amountUsd / unitPriceUsd).toFixed(8));

      return {
        symbol: catalog.symbol,
        assetId: catalog.assetId,
        assetName: catalog.name,
        assetClass: catalog.assetClass,
        tier: catalog.tier,
        side: item.side,
        amountUsd: item.amountUsd,
        estimatedQty,
        unitPriceUsd,
        priceSource: price.source,
        quoteExpiresAt,
      };
    }),
  );

  const totalUsd = Number(
    legs.reduce((sum, l) => sum + l.amountUsd, 0).toFixed(2),
  );
  const evaluation = evaluateMandate(legs, policy, { quoteExpiresAt });

  // Hard rule: blocked plans NEVER emit unsigned signing payloads
  const unsignedPayloads =
    evaluation.lane === "RED_BLOCKED"
      ? []
      : buildDeterministicUnsignedPayloads(planId, legs, quoteExpiresAt);

  return {
    planId,
    prompt,
    agentReasoning: intent.reasoning,
    parserMode: intent.parserMode,
    totalUsd,
    legs,
    evaluation,
    unsignedPayloads,
    quoteExpiresAt,
    isolationNotice:
      "KEY-ISOLATED RUNTIME: /api/agent/plan never imports crypto/stamp.ts and has zero access to TM_SIGNER_PRIVATE_KEY_HEX.",
  };
}
