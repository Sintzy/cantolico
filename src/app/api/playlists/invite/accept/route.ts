import { NextRequest, NextResponse } from 'next/server';
import { getClerkSession } from '@/lib/api-middleware';
import { loadInvite, markInviteAccepted } from '@/lib/invite-store';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';

/**
 * Old links pointed here and accepted on GET. Mail scanners and prefetchers
 * follow links, so GET now only forwards to the page, which accepts via POST.
 */
export function GET(request: NextRequest) {
  const target = new URL('/playlists/invite/accept', request.url);
  const token = request.nextUrl.searchParams.get('token');
  if (token) target.searchParams.set('token', token);
  return NextResponse.redirect(target);
}

export async function POST(request: NextRequest) {
  try {
    const session = await getClerkSession();
    if (!session) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }
    const limited = await enforceRateLimit(RATE_LIMITS.inviteLookup, `user:${session.user.id}`);
    if (limited) return limited;

    const body = await request.json().catch(() => null);
    const invite = await loadInvite('PlaylistMember', body?.token, session.user.email);
    if (!invite.ok) return NextResponse.json({ error: invite.error }, { status: invite.status });

    if (invite.member.status !== 'ACCEPTED' && !(await markInviteAccepted('PlaylistMember', invite.member.id))) {
      return NextResponse.json({ error: 'Convite já não está disponível' }, { status: 400 });
    }
    return NextResponse.json({ success: true, playlistId: invite.member.playlistId });
  } catch (error) {
    console.error('Error accepting invite:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
