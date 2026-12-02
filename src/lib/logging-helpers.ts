/**
 * Helpers de Logging para Domínios Específicos
 * 
 * Funções auxiliares que encapsulam a lógica de logging para diferentes
 * áreas do sistema, garantindo consistência e completude dos logs.
 */

import { logger } from './logger';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { NextRequest } from 'next/server';
import { ClerkSession } from '@/lib/api-middleware';
import {
  LogCategory,
  ApiRequestLogData,
  ApiResponseLogData,
  ApiErrorLogData,
  SongLogData,
  PlaylistLogData,
  EmailLogData,
  PerformanceLogData,
  SecurityLogData,
  ErrorContext,
} from '@/types/logging';

/**
 * ==========================================
 * UTILITY FUNCTIONS
 * ==========================================
 */

/**
 * Converte PostgrestError para ErrorContext
 */
export function toErrorContext(error: any): ErrorContext {
  if (!error) {
    return { error_message: 'Unknown error' };
  }
  
  // Se já é um ErrorContext válido, retorna
  if (error.error_message || error.error_code) {
    return error;
  }
  
  // Converte PostgrestError ou Error genérico
  return {
    error_message: error.message || String(error),
    error_code: error.code || error.name,
    error_type: error.constructor?.name || 'Error',
    stack_trace: error.stack,
  };
}

/**
 * ==========================================
 * HELPERS PARA API REQUESTS
 * ==========================================
 */

/**
 * Log de início de request API
 */
export function logApiRequestStart(data: ApiRequestLogData): void {
  logger.info('API request started', {
    category: LogCategory.API,
    user: data.user,
    http: {
      method: data.method as any,
      url: data.url,
      path: data.path,
      query_params: data.query_params,
    },
    network: data.network,
    correlation: data.correlation,
    domain: data.domain,
    tags: ['api', 'request-start', data.method.toLowerCase()],
    details: {
      body_params: data.body_params,
    },
  });
}

/**
 * Log de fim de request API (sucesso)
 */
export function logApiRequestEnd(data: ApiResponseLogData): void {
  logger.info('API request finished', {
    category: LogCategory.API,
    user: data.user,
    http: {
      method: data.method as any,
      url: data.url,
      path: data.path,
      status_code: data.status_code,
      response_time_ms: data.response_time_ms,
    },
    network: data.network,
    correlation: data.correlation,
    domain: data.domain,
    tags: ['api', 'request-end', data.method.toLowerCase(), `status-${data.status_code}`],
    details: {
      result_count: data.result_count,
      ...data.details,
    },
  });
}

/**
 * Log de erro em request API
 */
export function logApiRequestError(data: ApiErrorLogData): void {
  logger.error('API request failed', {
    category: LogCategory.API,
    user: data.user,
    http: {
      method: data.method as any,
      url: data.url,
      path: data.path,
      status_code: data.status_code,
      response_time_ms: data.response_time_ms,
    },
    network: data.network,
    correlation: data.correlation,
    domain: data.domain,
    error: data.error,
    tags: ['api', 'error', data.method.toLowerCase(), `status-${data.status_code}`],
  });
}

/**
 * ==========================================
 * HELPERS PARA SONGS
 * ==========================================
 */

/**
 * Log de visualização de música
 */
export function logSongViewed(data: SongLogData): void {
  logger.debug('Song viewed', {
    category: LogCategory.SONG,
    user: data.user,
    correlation: data.correlation,
    domain: {
      song_id: data.song_id,
      song_slug: data.song_slug,
    },
    tags: ['song', 'viewed'],
    details: data.details,
  });
}

/**
 * ==========================================
 * HELPERS PARA PLAYLISTS
 * ==========================================
 */

/**
 * Log de atualização de playlist
 */
export function logPlaylistUpdated(data: PlaylistLogData): void {
  logger.info('Playlist updated', {
    category: LogCategory.PLAYLIST,
    user: data.user,
    correlation: data.correlation,
    domain: {
      playlist_id: data.playlist_id,
      playlist_slug: data.playlist_slug,
    },
    tags: ['playlist', 'updated'],
    details: {
      operation: data.operation,
      ...data.details,
    },
  });
}

/**
 * Log de adição de música a playlist
 */
export function logPlaylistSongAdded(data: PlaylistLogData & { song_id: string | number }): void {
  logger.info('Song added to playlist', {
    category: LogCategory.PLAYLIST,
    user: data.user,
    correlation: data.correlation,
    domain: {
      playlist_id: data.playlist_id,
      song_id: data.song_id,
    },
    tags: ['playlist', 'song-added'],
    details: data.details,
  });
}

/**
 * Log de remoção de música de playlist
 */
export function logPlaylistSongRemoved(data: PlaylistLogData & { song_id: string | number }): void {
  logger.info('Song removed from playlist', {
    category: LogCategory.PLAYLIST,
    user: data.user,
    correlation: data.correlation,
    domain: {
      playlist_id: data.playlist_id,
      song_id: data.song_id,
    },
    tags: ['playlist', 'song-removed'],
    details: data.details,
  });
}

/**
 * ==========================================
 * HELPERS PARA EMAIL
 * ==========================================
 */

/**
 * Log de email enviado com sucesso
 */
export function logEmailSent(data: EmailLogData): void {
  logger.info(`${data.email_type} email sent`, {
    category: LogCategory.EMAIL,
    user: data.user,
    correlation: data.correlation,
    domain: {
      email_type: data.email_type,
      email_to: data.email_to,
      email_status: 'sent',
    },
    tags: ['email', 'sent', data.email_type || ''],
    details: {
      template: data.template,
      ...data.details,
    },
  });
}

/**
 * Log de falha no envio de email
 */
export function logEmailFailed(data: EmailLogData): void {
  logger.error(`${data.email_type} email failed`, {
    category: LogCategory.EMAIL,
    user: data.user,
    correlation: data.correlation,
    domain: {
      email_type: data.email_type,
      email_to: data.email_to,
      email_status: 'failed',
    },
    error: data.error,
    tags: ['email', 'error', 'failed', data.email_type || ''],
    details: data.details,
  });
}

/**
 * ==========================================
 * HELPERS PARA SEGURANÇA
 * ==========================================
 */

/**
 * Log de acesso não autorizado
 */
export function logUnauthorizedAccess(data: SecurityLogData): void {
  logger.security('Unauthorized access attempt', {
    category: LogCategory.SECURITY,
    user: data.user,
    network: data.network,
    correlation: data.correlation,
    tags: ['security', 'unauthorized', data.event_type],
    details: {
      event_type: data.event_type,
      resource: data.resource,
      ...data.details,
    },
  });
}

/**
 * Log de acesso proibido (sem permissões)
 */
export function logForbiddenAccess(data: SecurityLogData): void {
  logger.security('Forbidden access attempt', {
    category: LogCategory.SECURITY,
    user: data.user,
    network: data.network,
    correlation: data.correlation,
    tags: ['security', 'forbidden', data.event_type],
    details: {
      event_type: data.event_type,
      resource: data.resource,
      required_role: data.required_role,
      user_role: data.user?.user_role,
      ...data.details,
    },
  });
}

/**
 * ==========================================
 * HELPERS PARA FAVORITOS (STARS)
 * ==========================================
 */

/**
 * Log de música favoritada
 */
export function logSongStarred(data: { song_id: string | number; user?: any; correlation?: any; details?: any }): void {
  logger.info('Song starred', {
    category: LogCategory.USER,
    user: data.user,
    correlation: data.correlation,
    domain: {
      song_id: data.song_id,
    },
    tags: ['star', 'added', 'favorite'],
    details: {
      operation: 'ADDED',
      ...data.details,
    },
  });
}

/**
 * ==========================================
 * HELPERS PARA PERFORMANCE
 * ==========================================
 */

// Threshold de performance (configurável via env)
const SLOW_REQUEST_THRESHOLD_MS = parseInt(process.env.SLOW_REQUEST_THRESHOLD_MS || '500', 10);
const VERY_SLOW_REQUEST_THRESHOLD_MS = parseInt(process.env.VERY_SLOW_REQUEST_THRESHOLD_MS || '2000', 10);

/**
 * Log de request lenta (> 500ms)
 */
export function logSlowRequest(data: PerformanceLogData): void {
  const isVerySlow = data.response_time_ms > VERY_SLOW_REQUEST_THRESHOLD_MS;
  
  logger.warn('Slow API request detected', {
    category: LogCategory.PERFORMANCE,
    user: data.user,
    http: {
      method: data.http?.method,
      url: data.http?.url,
      path: data.http?.path,
      status_code: data.http?.status_code,
      response_time_ms: data.response_time_ms,
    },
    network: data.network,
    correlation: data.correlation,
    performance: {
      response_time_ms: data.response_time_ms,
      is_slow: true,
      is_very_slow: isVerySlow,
      threshold_ms: SLOW_REQUEST_THRESHOLD_MS,
      very_slow_threshold_ms: VERY_SLOW_REQUEST_THRESHOLD_MS,
    },
    domain: data.domain,
    tags: [
      'performance',
      'slow-request',
      isVerySlow ? 'very-slow' : 'moderately-slow',
      data.http?.method?.toLowerCase() || 'unknown-method',
      ...(data.tags || []),
    ],
    details: data.details,
  });
}

/**
 * ==========================================
 * USER ACTION LOGGING
 * ==========================================
 */

/**
 * Log de ação explícita do utilizador (mutações de negócio).
 * Vai buscar automaticamente o utilizador autenticado via Clerk.
 *
 * @param action  - Nome da ação (ex: 'song.favorited', 'playlist.created')
 * @param details - Detalhes opcionais (IDs, títulos, etc.)
 */
export async function logUserAction(
  action: string,
  details?: Record<string, unknown>
): Promise<void> {
  let userPayload: { user_id?: number; user_email?: string; user_role?: 'USER' | 'TRUSTED' | 'REVIEWER' | 'ADMIN' | 'SUPER_ADMIN' } | undefined;
  try {
    const u = await getAuthenticatedUser();
    if (u) {
      userPayload = { user_id: u.supabaseUserId, user_email: u.email, user_role: u.role as 'USER' | 'TRUSTED' | 'REVIEWER' | 'ADMIN' | 'SUPER_ADMIN' };
    }
  } catch { /* rota não autenticada */ }

  logger.info(`User action: ${action}`, {
    category: LogCategory.USER,
    user: userPayload,
    details: { action, ...details },
    tags: ['user-action', action.toLowerCase().replace(/[\s./]/g, '-')],
  });
}

// ================================================
// AÇÕES DE UTILIZADOR (auditoria)
// ================================================

export interface UserActionContext {
  userId: string;
  userEmail?: string;
  userName?: string;
  userRole?: 'USER' | 'TRUSTED' | 'REVIEWER' | 'ADMIN' | 'SUPER_ADMIN';
  ipAddress: string;
  userAgent?: string;
  sessionId?: string;
}

export interface ActionDetails {
  action: string;
  resource: string;
  resourceId?: string;
  method?: string;
  path?: string;
  changes?: Record<string, any>;
  previousValue?: any;
  newValue?: any;
  metadata?: Record<string, any>;
}

/**
 * Extrai contexto de usuário e rede da requisição
 */
export function extractUserContext(req: NextRequest, session: ClerkSession | null): UserActionContext {
  const ipAddress =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    req.headers.get('cf-connecting-ip') || // Cloudflare
    'unknown';

  const userAgent = req.headers.get('user-agent') || 'unknown';

  return {
    userId: session?.user?.id ? String(session.user.id) : 'anonymous',
    userEmail: session?.user?.email || undefined,
    userName: session?.user?.name || undefined,
    userRole: session?.user?.role as any || undefined,
    ipAddress,
    userAgent,
  };
}

/**
 * Log de criação de recurso
 */
export function logUserCreate(
  context: UserActionContext,
  details: ActionDetails
) {
  logger.info(`User created ${details.resource}`, {
    category: LogCategory.USER_ACTION,
    tags: ['user-action', 'create', details.resource],
    user: {
      user_id: context.userId,
      user_email: context.userEmail,
      user_name: context.userName,
      user_role: context.userRole,
    },
    network: {
      ip_address: context.ipAddress,
      user_agent: context.userAgent?.substring(0, 200),
    },
    http: {
      method: details.method as any,
      url: details.path,
    },
    domain: {
      song_id: details.resource === 'song' ? details.resourceId : undefined,
      playlist_id: details.resource === 'playlist' ? details.resourceId : undefined,
      submission_id: details.resource === 'submission' ? details.resourceId : undefined,
    },
    details: {
      operation: 'CREATE',
      action: details.action,
      resource_type: details.resource,
      new_value: details.newValue,
      changes: details.changes,
      ...details.metadata,
    },
  });
}

/**
 * Log de leitura/consulta de dados sensíveis
 */
export function logUserRead(
  context: UserActionContext,
  details: ActionDetails
) {
  logger.debug(`User accessed ${details.resource}`, {
    category: LogCategory.USER_ACTION,
    tags: ['user-action', 'read', details.resource],
    user: {
      user_id: context.userId,
      user_email: context.userEmail,
      user_name: context.userName,
      user_role: context.userRole,
    },
    network: {
      ip_address: context.ipAddress,
      user_agent: context.userAgent?.substring(0, 200),
    },
    http: {
      method: details.method as any,
      url: details.path,
    },
    domain: {
      song_id: details.resource === 'song' ? details.resourceId : undefined,
      playlist_id: details.resource === 'playlist' ? details.resourceId : undefined,
      submission_id: details.resource === 'submission' ? details.resourceId : undefined,
    },
    details: {
      operation: 'READ',
      action: details.action,
      resource_type: details.resource,
      ...details.metadata,
    },
  });
}
