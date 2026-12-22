/**
 * Best-effort guard so one browser cannot use up the free plan. It lives in memory, so each server
 * instance counts separately.
 */
const BURST = 60;
const PER_SECOND = 2;
const buckets = new Map<string, { tokens: number; at: number }>();

export function allow(visitor: string, now = Date.now()): boolean {
  if (buckets.size > 5000) buckets.clear();
  const last = buckets.get(visitor) ?? { tokens: BURST, at: now };
  const tokens = Math.min(BURST, last.tokens + ((now - last.at) / 1000) * PER_SECOND);
  const ok = tokens >= 1;
  buckets.set(visitor, { tokens: ok ? tokens - 1 : tokens, at: now });
  return ok;
}
