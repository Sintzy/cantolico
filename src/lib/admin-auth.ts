import { NextResponse } from 'next/server';
import { getClerkSession, type ClerkSession } from '@/lib/api-middleware';
import { hasRole, type UserRole } from '@/lib/auth/roles';

/** Body and status sent when access is refused. */
export interface Denial {
  status: 401 | 403;
  error: string;
  message?: string;
  code?: string;
}

export interface DenialResponses {
  unauthenticated?: Denial;
  forbidden?: Denial;
}

/** The same response whether the caller is signed out or lacks the role. */
export const denyAll = (denial: Denial): DenialResponses => ({ unauthenticated: denial, forbidden: denial });

const respond = ({ status, ...body }: Denial) => NextResponse.json(body, { status });

/** The error response to send, or null when `session` is at least `minimum`. */
export function checkRole(session: ClerkSession | null, minimum: UserRole, deny: DenialResponses = {}): NextResponse | null {
  if (!session) return respond(deny.unauthenticated ?? { status: 401, error: 'Não autenticado' });
  if (!hasRole(session.user.role, minimum)) return respond(deny.forbidden ?? { status: 403, error: 'Acesso negado' });
  return null;
}

type RoleGuard = Promise<{ error: NextResponse; session: null } | { error: null; session: ClerkSession }>;

/**
 * The role guard for API routes: returns the session when the account is at
 * least `minimum`, or the error response to send.
 */
export async function requireRole(minimum: UserRole, deny?: DenialResponses): RoleGuard {
  const session = await getClerkSession();
  const error = checkRole(session, minimum, deny);
  return error ? { error, session: null } : { error: null, session: session! };
}

/** ADMIN or SUPER_ADMIN. */
export function requireAdmin(deny?: DenialResponses): RoleGuard {
  return requireRole('ADMIN', deny);
}

/** REVIEWER, ADMIN or SUPER_ADMIN. */
export function requireReviewer(deny?: DenialResponses): RoleGuard {
  return requireRole('REVIEWER', deny);
}
