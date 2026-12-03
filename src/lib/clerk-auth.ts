import { auth } from '@clerk/nextjs/server';
import { createAdminSupabaseClient } from './supabase-admin';
import { escapeLikePattern, normalizeEmail } from './mass-collaboration';
import { fetchClerkUser, primaryVerifiedEmail } from './auth/clerk-api';
import { devEmailMatchEnabled } from './auth/dev-user-match';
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

const USER_COLUMNS = 'id, email, name, image, role';

/** Development only (see `auth/dev-user-match.ts`). Reads; never links the accounts. */
async function findByVerifiedEmail(clerkUserId: string) {
  const clerkUser = await fetchClerkUser(clerkUserId);
  const email = clerkUser && primaryVerifiedEmail(clerkUser);
  if (!email) {
    console.warn('[CLERK AUTH] DEV: a sessão não tem um email verificado');
    return null;
  }
  const { data } = await createAdminSupabaseClient()
    .from('User')
    .select(USER_COLUMNS)
    .ilike('email', escapeLikePattern(email))
    .limit(2);
  if (data?.length !== 1) {
    console.warn(`[CLERK AUTH] DEV: ${data?.length ? 'várias contas' : 'nenhuma conta'} na base de dados com o email desta sessão`);
    return null;
  }
  console.warn('[CLERK AUTH] DEV: sessão associada à conta com o mesmo email (DEV_MATCH_USERS_BY_EMAIL)');
  return data[0];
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
  const { data: linked, error } = await supabase
    .from('User')
    .select(USER_COLUMNS)
    .eq('clerkUserId', userId)
    .single();

  const user = linked ?? (devEmailMatchEnabled() ? await findByVerifiedEmail(userId) : null);

  if (!user) {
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
