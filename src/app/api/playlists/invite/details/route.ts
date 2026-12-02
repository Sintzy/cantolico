import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { loadInvite } from '@/lib/invite-store';
import { firstOf } from '@/lib/postgrest';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';

/** Only the signed-in owner of the invited address can read an invitation. */
export async function GET(request: NextRequest) {
  try {
    const session = await getClerkSession();
    if (!session) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }
    const limited = await enforceRateLimit(RATE_LIMITS.inviteLookup, `user:${session.user.id}`);
    if (limited) return limited;

    const invite = await loadInvite('PlaylistMember', request.nextUrl.searchParams.get('token'), session.user.email);
    if (!invite.ok) return NextResponse.json({ error: invite.error }, { status: invite.status });
    const { member } = invite;

    const [{ data: playlist, error: playlistError }, { data: inviter }] = await Promise.all([
      supabase.from('Playlist').select('id, name, description, User!Playlist_userId_fkey (name, image)').eq('id', member.playlistId).maybeSingle(),
      supabase.from('User').select('name, image').eq('id', member.invitedBy).maybeSingle(),
    ]);
    if (playlistError) throw playlistError;
    if (!playlist) return NextResponse.json({ error: 'Convite não encontrado' }, { status: 404 });

    return NextResponse.json({
      member: { id: member.id, playlistId: member.playlistId, userEmail: member.userEmail, status: member.status },
      playlist: { id: playlist.id, name: playlist.name, description: playlist.description },
      invitedBy: inviter || firstOf(playlist.User),
      invitedAt: member.invitedAt,
      status: member.status,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Error fetching invite details:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
