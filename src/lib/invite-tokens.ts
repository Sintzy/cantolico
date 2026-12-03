/**
 * Invitation tokens: `<member uuid>-<32 hex chars>`. When the membership row has
 * an `inviteTokenHash` the whole token must match it. Rows without one (sent
 * before the migration) are matched by id, and still require the invited email.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { isUuid } from './postgrest';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createInviteToken(memberId: string): { token: string; hash: string } {
  const token = `${memberId}-${randomBytes(16).toString('hex')}`;
  return { token, hash: hashInviteToken(token) };
}

export function parseInviteToken(token: unknown): { memberId: string; token: string } | null {
  if (typeof token !== 'string' || token.length < 37 || token.length > 200 || token[36] !== '-') return null;
  const memberId = token.slice(0, 36);
  return isUuid(memberId) ? { memberId, token } : null;
}

export function inviteTokenMatches(token: string, storedHash: unknown): boolean {
  if (storedHash === null || storedHash === undefined || storedHash === '') return true;
  if (typeof storedHash !== 'string') return false;
  const expected = Buffer.from(storedHash);
  const received = Buffer.from(hashInviteToken(token));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function isInviteExpired(invitedAt: string | null | undefined, now = Date.now()): boolean {
  if (!invitedAt) return true;
  // Timestamps without a zone are stored in UTC.
  const value = /(?:Z|[+-]\d{2}:?\d{2})$/.test(invitedAt) ? invitedAt : `${invitedAt}Z`;
  const time = Date.parse(value);
  return !Number.isFinite(time) || now - time > INVITE_TTL_MS;
}
