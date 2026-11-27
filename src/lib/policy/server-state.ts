import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Authoritative server-side emergency freeze state.
 * Cannot be bypassed by tampering with client-supplied `policy.frozen`.
 */
let serverFrozen = false;

export function isServerFrozen(): boolean {
  return serverFrozen;
}

export function setServerFrozen(frozen: boolean): void {
  serverFrozen = frozen;
}

export const AUTONOMOUS_HARD_CAP_USD = 25;
export const DAILY_HARD_CAP_USD = 500;
export const MAX_QUOTE_TTL_MS = 180_000;

export function validateQuoteWindow(quoteExpiresAt: string): {
  valid: boolean;
  reason?: string;
} {
  const expMs = Date.parse(quoteExpiresAt);
  if (Number.isNaN(expMs)) {
    return { valid: false, reason: "Invalid quoteExpiresAt timestamp." };
  }
  const now = Date.now();
  if (expMs <= now) {
    return { valid: false, reason: "Quote TTL expired (>2m) — re-quote required." };
  }
  if (expMs > now + MAX_QUOTE_TTL_MS) {
    return {
      valid: false,
      reason: "Quote TTL exceeds maximum 180s server window.",
    };
  }
  return { valid: true };
}

export type PinCheckResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string; detail: string };

/**
 * Fail-closed Live Mode PIN check.
 * Rejects with 503 if MANDATE_LIVE_PIN is unset (no hardcoded fallback PIN).
 */
export function verifyLivePin(providedPin?: string): PinCheckResult {
  const expectedPin = process.env.MANDATE_LIVE_PIN?.trim();
  if (!expectedPin) {
    return {
      ok: false,
      status: 503,
      error: "LIVE_PIN_NOT_CONFIGURED",
      detail:
        "MANDATE_LIVE_PIN is not set on the server. Live Mode operations fail closed until configured.",
    };
  }

  const candidate = providedPin?.trim();
  if (!candidate) {
    return {
      ok: false,
      status: 401,
      error: "PIN_REQUIRED",
      detail: "Operator PIN (MANDATE_LIVE_PIN) is required for Live Mode.",
    };
  }

  const h1 = createHash("sha256").update(candidate, "utf8").digest();
  const h2 = createHash("sha256").update(expectedPin, "utf8").digest();
  if (!timingSafeEqual(h1, h2)) {
    return {
      ok: false,
      status: 401,
      error: "INVALID_PIN",
      detail: "Incorrect MANDATE_LIVE_PIN.",
    };
  }

  return { ok: true };
}
