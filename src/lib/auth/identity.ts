/**
 * Effective role and moderation state of a signed-in account.
 */
import { getCachedClerkUser } from './clerk-api';
import { readModerationState, type ModerationState } from './moderation-state';
import { resolveRole, toAccessRole, type UserRole } from './roles';

export interface SessionClaimsShape {
  metadata?: Record<string, unknown>;
  publicMetadata?: Record<string, unknown>;
  role?: unknown;
  email?: unknown;
  name?: unknown;
}

/** Only present when the Clerk session token template exposes public metadata. */
export function claimMetadata(claims: unknown): Record<string, unknown> | undefined {
  const value = claims as SessionClaimsShape | null | undefined;
  return value?.publicMetadata ?? value?.metadata;
}

export interface Identity {
  /** Role to use in access checks (SUPER_ADMIN appears as ADMIN; restricted accounts as USER). */
  role: UserRole;
  /** The real role. */
  actualRole: UserRole;
  moderation: ModerationState;
}

/** Returns null when the account no longer exists in Clerk. */
export async function resolveIdentity(
  clerkUserId: string,
  claims: unknown,
  dbRole: unknown,
): Promise<Identity | null> {
  const fromClaims = claimMetadata(claims);
  let clerkUser: Awaited<ReturnType<typeof getCachedClerkUser>> = null;
  let reachable = true;

  try {
    clerkUser = await getCachedClerkUser(clerkUserId);
  } catch (error) {
    reachable = false;
    console.error('[AUTH] Clerk lookup failed:', error instanceof Error ? error.message : 'unknown error');
  }

  if (reachable && !clerkUser) return null;

  const metadata = reachable ? clerkUser?.public_metadata : fromClaims;
  const moderation = readModerationState(metadata, reachable ? clerkUser?.banned === true : false);
  const actualRole = resolveRole({
    clerk: reachable ? { ok: true, role: clerkUser?.public_metadata?.role } : { ok: false },
    claimRole: fromClaims?.role ?? (claims as SessionClaimsShape | undefined)?.role,
    dbRole,
  });
  const restricted = moderation.status === 'BANNED' || moderation.status === 'SUSPENDED';

  return { role: restricted ? 'USER' : toAccessRole(actualRole), actualRole, moderation };
}
