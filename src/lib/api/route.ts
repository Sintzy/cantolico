/**
 * The one wrapper for API routes: who may call it, plus request id, logging and
 * metrics. Resource rules (owner, member, ...) stay in the handler.
 */
import { NextRequest, NextResponse } from 'next/server';
import { checkRole, type DenialResponses } from '@/lib/admin-auth';
import { getClerkSession, type ClerkSession } from '@/lib/api-middleware';
import { applySecurityHeaders, protectApiRoute } from '@/lib/api-protection';
import { logAccessDenied, logCriticalAction, recordApiRequest } from '@/lib/api/request-log';
import type { UserRole } from '@/lib/auth/roles';
import { requestContext } from '@/lib/correlation-context';

export type RouteAuth = 'public' | 'user' | 'reviewer' | 'admin';

export interface RouteOptions<A extends RouteAuth> {
  auth: A;
  /** Replaces the default 401/403 bodies and statuses. */
  deny?: DenialResponses;
  /** Rejects other sites first and adds the API security headers. NOT authentication. */
  sameOrigin?: boolean;
  /** Recorded as a critical action once access is granted. */
  audit?: { action: string; description: string };
}

/** Public routes receive no session: they read it themselves if they need it. */
export type RouteSession<A extends RouteAuth> = A extends 'public' ? null : ClerkSession;

const MINIMUM: Record<Exclude<RouteAuth, 'public'>, UserRole> = {
  user: 'USER',
  reviewer: 'REVIEWER',
  admin: 'ADMIN',
};

function defaultDenials(auth: Exclude<RouteAuth, 'public'>): DenialResponses {
  if (auth === 'user') return { unauthenticated: { status: 401, error: 'Login necessário' } };
  return {
    unauthenticated: { status: 401, error: 'Acesso negado - Login necessário' },
    forbidden: { status: 403, error: `Acesso negado - Necessário nível ${MINIMUM[auth]}` },
  };
}

export function withRoute<A extends RouteAuth, C = unknown>(
  options: RouteOptions<A>,
  handler: (request: NextRequest, context: C, session: RouteSession<A>) => Response | Promise<Response>,
) {
  const level: RouteAuth = options.auth;

  return async (request: NextRequest, context: C): Promise<Response> => {
    if (options.sameOrigin) {
      const rejected = protectApiRoute(request);
      if (rejected) return rejected;
    }

    const startedAt = Date.now();
    const requestId = crypto.randomUUID();

    return requestContext.run({ requestId }, async () => {
      let session: ClerkSession | null = null;
      let response: Response;
      let failure: unknown;

      try {
        let denied: NextResponse | null = null;
        if (level !== 'public') {
          session = await getClerkSession();
          denied = checkRole(session, MINIMUM[level], { ...defaultDenials(level), ...options.deny });
        }
        if (denied) {
          logAccessDenied(request, session, denied.status);
          response = denied;
        } else {
          if (options.audit && session) {
            logCriticalAction(options.audit.action, options.audit.description, { method: request.method }, session, request);
          }
          response = await handler(request, context, session as RouteSession<A>);
        }
      } catch (error) {
        failure = error;
        console.error('[API]', request.method, new URL(request.url).pathname, error instanceof Error ? error.message : 'unknown error');
        response = NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
      }

      recordApiRequest({ request, status: response.status, durationMs: Date.now() - startedAt, requestId, session, error: failure });
      return options.sameOrigin ? applySecurityHeaders(response, request) : response;
    });
  };
}
