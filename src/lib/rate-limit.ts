/**
 * Fixed-window rate limiting. Uses the `consume_rate_limit` Postgres function
 * (shared by all instances) and falls back to per-instance memory when the
 * migration is not applied or the database is unavailable.
 */
import { createHash } from 'node:crypto';
import { isMissingFunction } from './postgrest';

export interface RateLimitRule {
  /** Namespace, e.g. `invite`. */
  scope: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfter: number;
}

export const RATE_LIMITS = {
  invite: { scope: 'invite', limit: 30, windowSeconds: 3600 },
  donation: { scope: 'donation', limit: 10, windowSeconds: 600 },
  search: { scope: 'search', limit: 120, windowSeconds: 60 },
  churchSearch: { scope: 'church-search', limit: 30, windowSeconds: 60 },
  submission: { scope: 'submission', limit: 10, windowSeconds: 3600 },
  inviteLookup: { scope: 'invite-lookup', limit: 60, windowSeconds: 600 },
  suggestion: { scope: 'song-suggestion', limit: 20, windowSeconds: 3600 },
  playlistCreate: { scope: 'playlist-create', limit: 30, windowSeconds: 3600 },
} satisfies Record<string, RateLimitRule>;

const memory = new Map<string, { count: number; resetAt: number }>();
const MEMORY_KEYS_LIMIT = 10_000;

export function consumeMemoryRateLimit(key: string, rule: RateLimitRule, cost = 1, now = Date.now()): RateLimitResult {
  if (memory.size >= MEMORY_KEYS_LIMIT) {
    for (const [entry, bucket] of memory) if (bucket.resetAt <= now) memory.delete(entry);
    if (memory.size >= MEMORY_KEYS_LIMIT) memory.clear();
  }
  const id = `${rule.scope}:${key}`;
  const existing = memory.get(id);
  const bucket = existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + rule.windowSeconds * 1000 };
  bucket.count += cost;
  memory.set(id, bucket);
  return {
    allowed: bucket.count <= rule.limit,
    remaining: Math.max(rule.limit - bucket.count, 0),
    retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

export function resetMemoryRateLimitsForTests() {
  memory.clear();
}

/** Client address as set by the hosting proxy. */
export function clientAddress(headers: Headers): string {
  return headers.get('x-real-ip')?.trim()
    || headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
}

let warned = false;

export async function checkRateLimit(rule: RateLimitRule, key: string, cost = 1): Promise<RateLimitResult> {
  // Keys can be IPs or emails; only a digest is stored.
  const digest = createHash('sha256').update(key).digest('hex');
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const { adminSupabase } = await import('./supabase-admin');
      const { data, error } = await adminSupabase.rpc('consume_rate_limit', {
        p_key: `${rule.scope}:${digest}`,
        p_limit: rule.limit,
        p_window_seconds: rule.windowSeconds,
        p_cost: cost,
      });
      const row = Array.isArray(data) ? data[0] : data;
      if (!error && row) {
        return { allowed: Boolean(row.allowed), remaining: Number(row.remaining), retryAfter: Number(row.retry_after) };
      }
      if (error && !isMissingFunction(error) && !warned) {
        warned = true;
        console.warn('[RATE_LIMIT] database limiter unavailable, using memory', { code: error.code });
      }
    } catch {
      // Fall through to the in-memory limiter.
    }
  }
  return consumeMemoryRateLimit(digest, rule, cost);
}

/** Returns a 429 response when the caller is over the limit, otherwise null. */
export async function enforceRateLimit(rule: RateLimitRule, key: string, cost = 1): Promise<Response | null> {
  const result = await checkRateLimit(rule, key, cost);
  if (result.allowed) return null;
  return Response.json(
    { error: 'Demasiados pedidos. Tenta novamente mais tarde.' },
    { status: 429, headers: { 'Retry-After': String(result.retryAfter) } },
  );
}
