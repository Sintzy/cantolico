import { getAuthenticatedUser } from '@/lib/clerk-auth';
import type { ModerationState } from '@/lib/auth/moderation-state';
import type { UserRole } from '@/lib/auth/roles';

/**
 * Sessão compatível com o formato antigo para manter compatibilidade
 */
export interface ClerkSession {
  user: {
    id: number;
    clerkUserId: string;
    /** Role for access checks: SUPER_ADMIN appears as ADMIN, banned/suspended accounts as USER. */
    role: UserRole;
    /** The account's real role. */
    actualRole: UserRole;
    moderation: ModerationState;
    email?: string;
    name?: string;
  };
}

/**
 * Obtém a sessão Clerk formatada para compatibilidade com código existente.
 *
 * Role and moderation come from Clerk (see `lib/auth/identity.ts`). Writes by
 * banned or suspended accounts are rejected centrally in `src/proxy.ts`.
 */
export async function getClerkSession(): Promise<ClerkSession | null> {
  const user = await getAuthenticatedUser();

  if (!user) {
    return null;
  }

  return {
    user: {
      id: user.supabaseUserId,
      clerkUserId: user.clerkUserId,
      role: user.role,
      actualRole: user.actualRole,
      moderation: user.moderation,
      // The database account is the source of truth for collaboration. Clerk
      // session claims are optional and may contain a differently-cased email.
      email: user.email || undefined,
      name: user.name || undefined,
    }
  };
}
