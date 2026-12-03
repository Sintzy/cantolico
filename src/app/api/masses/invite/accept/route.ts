import { NextRequest, NextResponse } from 'next/server';
import { logUserAction } from '@/lib/logging-helpers';
import { loadInvite, markInviteAccepted } from '@/lib/invite-store';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import type { ClerkSession } from '@/lib/api-middleware';
import { withRoute } from '@/lib/api/route';

async function POSTHandler(request: NextRequest, _context: unknown, session: ClerkSession) {
  const limited = await enforceRateLimit(RATE_LIMITS.inviteLookup, `user:${session.user.id}`);
  if (limited) return limited as NextResponse;

  const body = await request.json().catch(() => null);
  const invite = await loadInvite('MassMember', body?.token, session.user.email);
  if (!invite.ok) {
    return NextResponse.json({ error: invite.error }, { status: invite.status });
  }
  const { member } = invite;

  try {
    if (member.status !== 'ACCEPTED' && !(await markInviteAccepted('MassMember', member.id))) {
      return NextResponse.json({ error: 'Convite já não está disponível' }, { status: 400 });
    }
  } catch (error) {
    console.error('[MASS INVITE ACCEPT]', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Erro ao aceitar convite' }, { status: 500 });
  }

  await logUserAction('mass.invite.accepted', { mass_id: member.massId, member_id: member.id });
  return NextResponse.json({ success: true, massId: member.massId });
}

export const POST = withRoute({ auth: 'user', deny: { unauthenticated: { status: 401, error: 'Não autenticado' } } }, POSTHandler);
