import { NextRequest, NextResponse } from 'next/server';
import { getClerkSession } from '@/lib/api-middleware';
import { logUserAction } from '@/lib/logging-helpers';
import { withLogging } from '@/lib/api-route-wrapper';
import { loadInvite, markInviteAccepted } from '@/lib/invite-store';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';

async function POSTHandler(request: NextRequest) {
  const session = await getClerkSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  }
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

export const POST = withLogging(POSTHandler, { tags: ['masses'] });
