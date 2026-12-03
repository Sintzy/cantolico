/** Server-only: request, access and audit logging shared by `withRoute`. */
import { after, type NextRequest } from 'next/server';
import type { ClerkSession } from '@/lib/api-middleware';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { redactUrl } from '@/lib/log-redaction';
import { logger } from '@/lib/logger';
import { logUnauthorizedAccess } from '@/lib/logging-helpers';
import { recordRequest } from '@/lib/otel-metrics';
import { LogCategory, type UserContext } from '@/types/logging';

const SLOW_REQUEST_MS = 3000;
const VERY_SLOW_REQUEST_MS = 10_000;

function clientNetwork(request: NextRequest) {
  return {
    ip_address: request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown',
    user_agent: (request.headers.get('user-agent') || '').substring(0, 200),
  };
}

function userOf(session: ClerkSession | null): UserContext | undefined {
  return session
    ? { user_id: session.user.id, user_email: session.user.email, user_role: session.user.role }
    : undefined;
}

/** Successful reads are only logged for the areas worth auditing. */
function isWorthLogging(path: string, method: string): boolean {
  if (path.startsWith('/api/health')) return false;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') return true;
  return ['/api/admin/', '/api/musics/', '/api/playlists/'].some((prefix) => path.startsWith(prefix));
}

export interface ApiRequestRecord {
  request: NextRequest;
  status: number;
  durationMs: number;
  requestId: string;
  /** Set when the wrapper already loaded it. */
  session: ClerkSession | null;
  error?: unknown;
}

async function writeRequestLog({ request, status, durationMs, requestId, session, error }: ApiRequestRecord) {
  const { method } = request;
  const path = new URL(request.url).pathname;
  const failed = Boolean(error) || status >= 500;
  const slow = durationMs > SLOW_REQUEST_MS;
  if (!failed && !slow && status < 400 && !isWorthLogging(path, method)) return;

  let user = userOf(session);
  if (!user) {
    const found = await getAuthenticatedUser().catch(() => null);
    if (found) user = { user_id: found.supabaseUserId, user_email: found.email, user_role: found.role };
  }

  const shared = {
    user,
    network: clientNetwork(request),
    correlation: { request_id: requestId },
    http: { method: method as any, url: redactUrl(request.url), path, status_code: status, response_time_ms: durationMs },
  };
  const message = `${method} ${path} → ${status} (${durationMs}ms)`;

  if (failed) {
    logger.error(message, {
      ...shared,
      category: LogCategory.API,
      error: error ? {
        error_message: (error as Error).message || String(error),
        error_type: (error as Error).name || 'UnknownError',
        stack_trace: (error as Error).stack,
      } : undefined,
      tags: ['request-end', '5xx'],
    });
  } else if (status >= 400) {
    logger.warn(message, { ...shared, category: LogCategory.API, tags: ['request-end', '4xx'] });
  } else if (isWorthLogging(path, method)) {
    logger.info(message, { ...shared, category: LogCategory.API, tags: ['request-end'] });
  }

  if (slow) {
    const verySlow = durationMs > VERY_SLOW_REQUEST_MS;
    logger.warn(`${verySlow ? 'VERY SLOW' : 'SLOW'}: ${method} ${path} (${durationMs}ms)`, {
      ...shared,
      category: LogCategory.PERFORMANCE,
      performance: { response_time_ms: durationMs, threshold_ms: verySlow ? VERY_SLOW_REQUEST_MS : SLOW_REQUEST_MS, is_very_slow: verySlow },
      tags: verySlow ? ['performance', 'slow-request', 'critical'] : ['performance', 'slow-request'],
    });
  }
}

/** Metrics now; the log after the response is sent. */
export function recordApiRequest(record: ApiRequestRecord): void {
  recordRequest(record.request.method, new URL(record.request.url).pathname, record.status, record.durationMs);
  const write = () => writeRequestLog(record).catch(() => {});
  try {
    after(write);
  } catch {
    void write(); // No request scope.
  }
}

export function logAccessDenied(request: NextRequest, session: ClerkSession | null, status: number): void {
  const resource = new URL(request.url).pathname;
  logUnauthorizedAccess({
    event_type: 'unauthorized_access',
    resource,
    user: userOf(session),
    network: clientNetwork(request),
    details: { method: request.method, status, isAdminAttempt: resource.startsWith('/api/admin') },
  });
}

/** Audit trail for sensitive operations. */
export function logCriticalAction(
  action: string,
  description: string,
  details: Record<string, unknown>,
  session: ClerkSession | null,
  request: NextRequest,
): void {
  logger.warn(`CRITICAL ACTION: ${action} — ${description}`, {
    category: LogCategory.SECURITY,
    user: userOf(session),
    network: { ip_address: clientNetwork(request).ip_address },
    tags: ['critical-action', 'security', action.toLowerCase().replace(/\s+/g, '-')],
    details: { action, description, url: redactUrl(request.url), ...details },
  });
}
