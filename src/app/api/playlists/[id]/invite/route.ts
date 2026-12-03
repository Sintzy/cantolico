import { NextRequest, NextResponse } from 'next/server';
import { getPlaylistAccess, invitePlaylistMember } from '@/lib/data/playlists';
import { logUserAction } from '@/lib/logging-helpers';
import { normalizeEmail } from '@/lib/mass-collaboration';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import type { ClerkSession } from '@/lib/api-middleware';
import { withRoute } from '@/lib/api/route';

async function POSTHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
  session: ClerkSession,
) {
  try {
    const { id: playlistId } = await params;
    const body = await request.json().catch(() => null);
    const email = normalizeEmail(body?.email);
    if (!email) {
      return NextResponse.json({ error: 'Email válido é obrigatório' }, { status: 400 });
    }

    const access = await getPlaylistAccess(playlistId, session.user);
    if (!access) {
      return NextResponse.json({ error: 'Playlist não encontrada' }, { status: 404 });
    }
    if (!access.canManage) {
      return NextResponse.json({ error: 'Apenas o criador da playlist pode convidar membros' }, { status: 403 });
    }

    const limited = await enforceRateLimit(RATE_LIMITS.invite, `user:${session.user.id}`);
    if (limited) return limited as NextResponse;

    const outcome = await invitePlaylistMember({ playlist: access.playlist, email, inviter: session.user });
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    await logUserAction('playlist.invited', { playlist_id: playlistId, member_id: outcome.memberId });
    return NextResponse.json({ success: true, message: 'Convite enviado com sucesso' });
  } catch (error) {
    console.error('Error in playlist invite:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export const POST = withRoute({ auth: 'user', deny: { unauthenticated: { status: 401, error: 'Não autenticado' } } }, POSTHandler);
