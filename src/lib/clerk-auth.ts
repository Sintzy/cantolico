import { auth } from '@clerk/nextjs/server';
import { createAdminSupabaseClient } from './supabase-admin';
import { normalizeEmail } from './mass-collaboration';
import { resolveIdentity } from './auth/identity';
import type { ModerationState } from './auth/moderation-state';
import type { UserRole } from './auth/roles';

export type { UserRole };

export interface AuthenticatedUser {
  clerkUserId: string;
  supabaseUserId: number;
  email: string;
  name: string | null;
  image: string | null;
  /** Role for access checks: SUPER_ADMIN appears as ADMIN, banned/suspended accounts as USER. */
  role: UserRole;
  /** The account's real role. */
  actualRole: UserRole;
  moderation: ModerationState;
  isBanned: boolean;
  suspendedUntil: string | null;
}

/**
 * Obtém o utilizador autenticado atual com dados do Supabase
 * Retorna null se não autenticado
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const { userId, sessionClaims } = await auth();

  if (!userId) {
    return null;
  }

  const supabase = createAdminSupabaseClient();

  // Buscar utilizador no Supabase pelo clerkUserId
  const { data: user, error } = await supabase
    .from('User')
    .select('id, email, name, image, role')
    .eq('clerkUserId', userId)
    .single();

  if (error || !user) {
    console.error('[CLERK AUTH] Utilizador não encontrado no Supabase', { code: error?.code });
    return null;
  }

  const identity = await resolveIdentity(userId, sessionClaims, user.role);

  if (!identity) {
    return null;
  }

  const claimName = (sessionClaims as { name?: unknown } | null | undefined)?.name;

  return {
    clerkUserId: userId,
    supabaseUserId: user.id,
    email: normalizeEmail(user.email) || user.email,
    name: user.name || (typeof claimName === 'string' ? claimName : null),
    image: user.image,
    role: identity.role,
    actualRole: identity.actualRole,
    moderation: identity.moderation,
    isBanned: identity.moderation.status === 'BANNED',
    suspendedUntil: identity.moderation.suspendedUntil,
  };
}
