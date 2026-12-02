import { NextResponse } from 'next/server';
import { getClerkSession, ClerkSession } from '@/lib/api-middleware';
import { hasRole, type UserRole } from '@/lib/auth/roles';

type RoleGuard = Promise<{ error: NextResponse | null; session: ClerkSession | null }>;

/**
 * The role guard for API routes: returns the session when the account is at
 * least `minimum`, or the error response to send.
 */
export async function requireRole(minimum: UserRole): RoleGuard {
  const session = await getClerkSession();

  if (!session) {
    return {
      error: NextResponse.json({ error: 'Não autenticado' }, { status: 401 }),
      session: null
    };
  }

  if (!hasRole(session.user.role, minimum)) {
    return {
      error: NextResponse.json({ error: 'Acesso negado' }, { status: 403 }),
      session: null
    };
  }

  return { error: null, session };
}

/** ADMIN or SUPER_ADMIN. */
export function requireAdmin(): RoleGuard {
  return requireRole('ADMIN');
}

/** REVIEWER, ADMIN or SUPER_ADMIN. */
export function requireReviewer(): RoleGuard {
  return requireRole('REVIEWER');
}
