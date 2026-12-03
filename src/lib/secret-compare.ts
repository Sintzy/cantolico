import { timingSafeEqual } from 'node:crypto';

/**
 * Constant-time comparison for shared secrets (cron, revalidation).
 * Fails closed: an unset or empty expected secret never matches.
 */
export function secretMatches(provided: string | null | undefined, expected: string | undefined): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** True when the request carries `Authorization: Bearer <CRON_SECRET>`. */
export function isAuthorizedCronRequest(headers: Headers): boolean {
  const header = headers.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  return secretMatches(token, process.env.CRON_SECRET);
}
