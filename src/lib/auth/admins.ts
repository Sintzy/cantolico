/** Server-only lookups about the accounts being managed. */
import { adminSupabase } from '@/lib/supabase-admin';
import { fetchClerkUser } from './clerk-api';
import { readModerationState, type ModerationState } from './moderation-state';
import { hasRole, parseRole, resolveRole, type UserRole } from './roles';
import { ServiceError } from './service-error';

export interface ManagedUser {
  id: number;
  clerkUserId: string | null;
  email: string | null;
  name: string | null;
  role: UserRole;
  moderation: ModerationState;
  publicMetadata: Record<string, unknown> | undefined;
}

export function parseUserId(value: unknown): number {
  const text = String(value ?? '');
  if (!/^[1-9]\d{0,9}$/.test(text)) throw new ServiceError('ID de utilizador inválido', 400);
  return Number(text);
}

/** Loads a target account with its authoritative (Clerk) role and moderation state. */
export async function loadManagedUser(userId: number): Promise<ManagedUser> {
  const { data, error } = await adminSupabase
    .from('User')
    .select('id, clerkUserId, email, name, role')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw new Error(`User lookup failed: ${error.message}`);
  if (!data) throw new ServiceError('Utilizador não encontrado', 404);

  // Errors propagate: management actions must not act on a guessed role.
  const clerkUser = data.clerkUserId ? await fetchClerkUser(data.clerkUserId) : null;

  return {
    id: data.id,
    clerkUserId: clerkUser ? data.clerkUserId : null,
    email: data.email,
    name: data.name,
    role: resolveRole({ clerk: { ok: true, role: clerkUser?.public_metadata?.role }, dbRole: data.role }),
    moderation: readModerationState(clerkUser?.public_metadata, clerkUser?.banned === true),
    publicMetadata: clerkUser?.public_metadata,
  };
}

/** Counts administrators other than `userId`, confirming each candidate against Clerk. */
export async function countOtherAdmins(userId: number): Promise<number> {
  const candidates: Array<{ id: number; clerkUserId: string | null; role: string }> = [];

  for (const role of ['ADMIN', 'SUPER_ADMIN']) {
    const { data, error } = await adminSupabase
      .from('User')
      .select('id, clerkUserId, role')
      .eq('role', role)
      .neq('id', userId)
      .limit(50);
    // The database enum may not know SUPER_ADMIN.
    if (error && role === 'ADMIN') throw new Error(`Admin lookup failed: ${error.message}`);
    candidates.push(...(data ?? []));
  }

  let count = 0;
  for (const candidate of candidates) {
    if (!candidate.clerkUserId) continue;
    const clerkUser = await fetchClerkUser(candidate.clerkUserId);
    if (!clerkUser || clerkUser.banned) continue;
    const role = parseRole(clerkUser.public_metadata?.role) ?? parseRole(candidate.role);
    if (hasRole(role, 'ADMIN')) count += 1;
    if (count > 0) break;
  }
  return count;
}

/** Writes the role mirror. Falls back to ADMIN if the database cannot store SUPER_ADMIN. */
export async function mirrorRole(userId: number, role: UserRole): Promise<boolean> {
  const write = (value: UserRole) => adminSupabase
    .from('User')
    .update({ role: value, updatedAt: new Date().toISOString() })
    .eq('id', userId);

  let { error } = await write(role);
  if (error && role === 'SUPER_ADMIN') ({ error } = await write('ADMIN'));
  if (error) console.error('[ROLE_MIRROR] Failed to mirror role:', { userId, code: error.code });
  return !error;
}
