/**
 * Makes free text safe to embed in a PostgREST `.or()` expression: removes the
 * characters that delimit or group filters, and LIKE wildcards.
 */
export function sanitizeFilterTerm(value: string, maxLength = 100): string {
  return value.replace(/[,()"'\\%_*:{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

/** Parses a positive integer query parameter, clamped to `max`. */
export function boundedInt(value: string | null, fallback: number, max: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(1, parsed)) : fallback;
}
