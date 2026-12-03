import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logApiRequestError, toErrorContext, logUserAction } from '@/lib/logging-helpers';
import { sendEmail, createWarningEmailTemplate, createBanEmailTemplate, createSuspensionEmailTemplate } from '@/lib/email';
import { parseUserId } from '@/lib/auth/admins';
import { errorResponse } from '@/lib/auth/http';
import { moderateUser } from '@/lib/auth/moderation-service';
import { ServiceError } from '@/lib/auth/service-error';
import { withRoute } from '@/lib/api/route';
import type { ClerkSession } from '@/lib/api-middleware';

const ModerateUserSchema = z.object({
  // 'WARN' is what the review page sends.
  action: z.enum(['WARN', 'WARNING', 'SUSPENSION', 'BAN']).transform(value => value === 'WARN' ? 'WARNING' as const : value),
  reason: z.string().trim().min(1, 'Motivo é obrigatório').max(1000),
  moderatorNote: z.string().max(2000).optional(),
  duration: z.number().positive().max(3650).optional(), // Duration in days for suspensions
});

async function notify(
  action: 'WARNING' | 'SUSPENSION' | 'BAN',
  to: string,
  name: string,
  reason: string,
  moderator: string,
  expiresAt: string | null,
) {
  // The templates escape their arguments.
  const args = [name, reason] as const;
  const by = moderator;
  if (action === 'WARNING') {
    await sendEmail({ type: 'moderation_warning', to, subject: 'Advertência Recebida - Cantólico', html: createWarningEmailTemplate(...args, by) });
  } else if (action === 'SUSPENSION') {
    const duration = expiresAt
      ? `Até ${new Date(expiresAt).toLocaleDateString('pt-PT')} às ${new Date(expiresAt).toLocaleTimeString('pt-PT')}`
      : 'Duração indeterminada';
    await sendEmail({ type: 'moderation_suspension', to, subject: 'Conta Suspensa Temporariamente - Cantólico', html: createSuspensionEmailTemplate(...args, duration, by) });
  } else {
    await sendEmail({ type: 'moderation_ban', to, subject: 'Conta Banida Permanentemente - Cantólico', html: createBanEmailTemplate(...args, by) });
  }
}

function clientIp(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
}

function failure(request: NextRequest, error: unknown) {
  if (!(error instanceof ServiceError)) {
    logApiRequestError({
      method: request.method,
      url: request.url,
      path: new URL(request.url).pathname,
      status_code: 500,
      error: toErrorContext(error),
    });
  }
  return errorResponse(error, 'MODERATION');
}

const ROLE_DENIAL = {
  unauthenticated: { status: 401, error: 'Não autenticado' },
  forbidden: { status: 403, error: 'Acesso negado' },
} as const;

async function POSTHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
  session: ClerkSession,
) {
  try {
    const targetId = parseUserId((await params).id);
    const parsed = ModerateUserSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dados de moderação inválidos' }, { status: 400 });
    }
    const { action, reason, moderatorNote, duration } = parsed.data;

    const { target, expiresAt, warnings } = await moderateUser({
      actor: { id: session.user.id, role: session.user.actualRole },
      targetId,
      action,
      reason,
      moderatorNote,
      durationDays: duration,
      ipAddress: clientIp(request),
    });

    if (target.email) {
      try {
        await notify(action, target.email, target.name || 'Utilizador', reason, session.user.name || 'Equipa de Moderação', expiresAt);
      } catch (emailError) {
        console.error('[MODERATION] Email failed:', emailError instanceof Error ? emailError.message : 'unknown error');
      }
    }

    await logUserAction('user.moderated', { target_user_id: targetId, action });
    return NextResponse.json({
      success: true,
      message: `Moderação ${action} aplicada com sucesso`,
      warning: warnings[0],
    });
  } catch (error) {
    return failure(request, error);
  }
}

async function DELETEHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
  session: ClerkSession,
) {
  try {
    // Reviewers may only lift warnings; the moderation service enforces it.
    const targetId = parseUserId((await params).id);
    const { warnings } = await moderateUser({
      actor: { id: session.user.id, role: session.user.actualRole },
      targetId,
      action: 'LIFT',
    });

    await logUserAction('user.moderation.removed', { target_user_id: targetId });
    return NextResponse.json({
      success: true,
      message: 'Moderação removida com sucesso',
      warning: warnings[0],
    });
  } catch (error) {
    return failure(request, error);
  }
}

export const POST = withRoute({ auth: 'reviewer', deny: ROLE_DENIAL }, POSTHandler);
export const DELETE = withRoute({ auth: 'reviewer', deny: ROLE_DENIAL }, DELETEHandler);
