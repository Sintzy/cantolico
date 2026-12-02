/**
 * Moderation state as stored in Clerk `publicMetadata` (authoritative).
 * Pure module.
 */
import type { ModerationAction, ModerationStatus } from './roles';

export interface ModerationState {
  status: ModerationStatus;
  /** ISO date; null for an indefinite suspension or when not suspended. */
  suspendedUntil: string | null;
}

type Metadata = Record<string, unknown> | null | undefined;

export function readModerationState(metadata: Metadata, clerkBanned = false, now = Date.now()): ModerationState {
  const status = metadata?.moderationStatus;
  if (clerkBanned || metadata?.isBanned === true || status === 'BANNED') {
    return { status: 'BANNED', suspendedUntil: null };
  }

  const until = metadata?.suspendedUntil;
  if (typeof until === 'string' && until) {
    const expiry = Date.parse(until);
    // An unreadable expiry stays suspended (fail closed).
    if (Number.isNaN(expiry) || expiry > now) return { status: 'SUSPENDED', suspendedUntil: until };
    return { status: 'ACTIVE', suspendedUntil: null };
  }

  if (status === 'SUSPENDED') return { status: 'SUSPENDED', suspendedUntil: null };
  if (status === 'WARNING') return { status: 'WARNING', suspendedUntil: null };
  return { status: 'ACTIVE', suspendedUntil: null };
}

/** Banned and currently suspended accounts may not change anything. */
export function isRestricted(state: ModerationState): boolean {
  return state.status === 'BANNED' || state.status === 'SUSPENDED';
}

/** True when the metadata carries any moderation information. */
export function hasModerationMetadata(metadata: Metadata): boolean {
  return Boolean(metadata) && ['moderationStatus', 'isBanned', 'suspendedUntil'].some(key => key in metadata!);
}

export function suspensionExpiry(durationDays: number | undefined, now = Date.now()): string | null {
  if (!durationDays || !Number.isFinite(durationDays) || durationDays <= 0) return null;
  return new Date(now + durationDays * 86_400_000).toISOString();
}

/**
 * Patch merged into Clerk publicMetadata (`null` removes a key). Returns null
 * when nothing must change: a warning never weakens a ban or suspension.
 */
export function moderationMetadataPatch(
  action: ModerationAction,
  current: ModerationState,
  expiresAt: string | null = null,
): Record<string, unknown> | null {
  switch (action) {
    case 'BAN':
      return { isBanned: true, moderationStatus: 'BANNED', suspendedUntil: null };
    case 'SUSPENSION':
      return { isBanned: false, moderationStatus: 'SUSPENDED', suspendedUntil: expiresAt };
    case 'WARNING':
      return isRestricted(current)
        ? null
        : { isBanned: false, moderationStatus: 'WARNING', suspendedUntil: null };
    case 'LIFT':
      return { isBanned: false, moderationStatus: 'ACTIVE', suspendedUntil: null, bannedAt: null, bannedReason: null };
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Requests a restricted account may not make. Provider webhooks carry their own
 * signatures and no user session.
 */
export function isRestrictedMutation(method: string, pathname: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  return !pathname.startsWith('/api/webhooks/');
}
