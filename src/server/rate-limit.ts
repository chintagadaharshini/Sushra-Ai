import "server-only";
// Fixed-window rate limiter kept in process memory. Adequate for the single Render instance this
// prototype runs on; with several instances, move the counters to a shared store (e.g. Redis).
import { ApiError } from "./api-error";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

export const LIMITS = {
  shareView: { limit: 30, windowMs: 60_000 },
  loginFailIp: { limit: 20, windowMs: 15 * 60_000 }, // failed sign-ins per IP
  loginFailAccount: { limit: 8, windowMs: 15 * 60_000 }, // failed sign-ins per email/mobile
  register: { limit: 20, windowMs: 60 * 60_000 }, // new accounts per IP
  aiExplain: { limit: 10, windowMs: 60_000 }, // per user (calls an external LLM)
  interpret: { limit: 30, windowMs: 60_000 }, // per user (may call an external LLM)
  tts: { limit: 40, windowMs: 60_000 }, // per user (Sarvam TTS)
  voiceSession: { limit: 10, windowMs: 60_000 }, // per user (Studio voice connections)
  upload: { limit: 10, windowMs: 10 * 60_000 }, // per user (report uploads + extraction)
  apiRead: { limit: 300, windowMs: 60_000 }, // per user, every authenticated GET (see withAuth)
  apiWrite: { limit: 60, windowMs: 60_000 }, // per user, every authenticated POST/PUT/PATCH/DELETE (see withAuth)
} as const;

export type LimitName = keyof typeof LIMITS;

/** Counts one hit; returns seconds until the window resets when the limit is exceeded. */
export function hit(name: LimitName, key: string, now = Date.now()): { ok: true } | { ok: false; retryAfter: number } {
  const { limit, windowMs } = LIMITS[name];
  if (now - lastSweep > 60_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    lastSweep = now;
  }
  const id = `${name}:${key}`;
  const b = buckets.get(id);
  if (!b || b.resetAt <= now) {
    buckets.set(id, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  b.count++;
  if (b.count > limit) return { ok: false, retryAfter: Math.ceil((b.resetAt - now) / 1000) };
  return { ok: true };
}

export class RateLimitError extends ApiError {
  constructor(public retryAfter: number) {
    super(429, `Too many requests. Please wait ${retryAfter < 120 ? `${retryAfter} seconds` : `${Math.ceil(retryAfter / 60)} minutes`} and try again.`, "RATE_LIMITED");
  }
}

/** Throws a 429 ApiError when `key` has exceeded the named limit. */
export function enforce(name: LimitName, key: string) {
  const r = hit(name, key);
  if (!r.ok) throw new RateLimitError(r.retryAfter);
}

/** Client IP as seen behind Render's proxy (first X-Forwarded-For entry). */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Seconds until `key` may try again, or 0 if it is not currently over the limit (does not count a hit). */
export function blockedFor(name: LimitName, key: string, now = Date.now()): number {
  const b = buckets.get(`${name}:${key}`);
  return b && b.resetAt > now && b.count >= LIMITS[name].limit ? Math.ceil((b.resetAt - now) / 1000) : 0;
}

export function clear(name: LimitName, key: string) {
  buckets.delete(`${name}:${key}`);
}

/** For tests only. */
export function resetRateLimits() {
  buckets.clear();
}
