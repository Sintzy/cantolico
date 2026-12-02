import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase } from '@/lib/supabase-admin';
import { logApiRequestError, logPlaylistSongRemoved, toErrorContext, logUserAction } from '@/lib/logging-helpers';
import { withPlaylistLogging } from '@/lib/api-route-wrapper';
import { emailsMatch, normalizeEmail } from '@/lib/mass-collaboration';
import { findUsersByEmails } from '@/lib/user-lookup';
import { isSafeId } from '@/lib/postgrest';
import { getClerkSession } from '@/lib/api-middleware';
// GET: List playlist members
async function GETHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    const { id: playlistId } = await params;

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is playlist owner
    const { data: playlist, error: playlistError } = await adminSupabase
      .from('Playlist')
      .select('userId, name')
      .eq('id', playlistId)
      .single();

    if (playlistError || !playlist) {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 404 });
    }

    if (playlist.userId !== session.user.id && session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Get playlist members
    const { data: members, error: membersError } = await adminSupabase
      .from('PlaylistMember')
      .select(`
        id,
        userEmail,
        role,
        status,
        invitedAt,
        acceptedAt
      `)
      .eq('playlistId', playlistId)
      .order('invitedAt', { ascending: false });

    if (membersError) {
      logApiRequestError({
        method: request.method,
        url: request.url,
        path: '/api/playlists/[id]/members',
        status_code: 500,
        error: toErrorContext(membersError),
        details: { action: 'fetch_members', playlistId } as any
      });
      return NextResponse.json({ error: 'Failed to fetch members' }, { status: 500 });
    }

    // Account details are shown for the owner and ACCEPTED members only, so a
    // pending invitation does not reveal whether the address has an account.
    const acceptedEmails = (members || [])
      .filter((member: any) => member.status === 'ACCEPTED')
      .map((member: any) => normalizeEmail(member.userEmail))
      .filter((email): email is string => email !== null);

    const [{ data: owner }, usersData] = await Promise.all([
      adminSupabase.from('User').select('id, name, email, image').eq('id', playlist.userId).maybeSingle(),
      findUsersByEmails(acceptedEmails),
    ]);

    // Format members more efficiently
    const formattedMembers = (members || []).map((member: any) => {
      const userData = member.status === 'ACCEPTED'
        ? usersData.find(user => emailsMatch(user.email, member.userEmail))
        : undefined;
      return {
        id: member.id,
        email: member.userEmail,
        name: userData?.name || null,
        image: userData?.image || null,
        role: member.role === 'OWNER' ? 'owner' : 'editor',
        status: member.status === 'ACCEPTED' ? 'accepted' : 'pending',
        joinedAt: member.acceptedAt || member.invitedAt
      };
    });

    // Add owner to the members list (faster construction)
    const allMembers = [
      {
        id: `owner-${playlist.userId}`,
        email: owner?.email || '',
        name: owner?.name || null,
        image: owner?.image || null,
        role: 'owner',
        status: 'accepted',
        joinedAt: new Date().toISOString()
      },
      ...formattedMembers
    ];

    return NextResponse.json(allMembers);

  } catch (error) {
    logApiRequestError({
      method: request.method,
      url: request.url,
      path: '/api/playlists/[id]/members',
      status_code: 500,
      error: toErrorContext(error),
      details: { action: 'members_get_error' }
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE: Remove member or cancel invitation
async function DELETEHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    const { id: playlistId } = await params;
    const url = new URL(request.url);
    const memberId = url.searchParams.get('memberId');

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isSafeId(memberId)) {
      return NextResponse.json({ error: 'Member ID is required' }, { status: 400 });
    }

    // Check if user is playlist owner
    const { data: playlist, error: playlistError } = await adminSupabase
      .from('Playlist')
      .select('userId')
      .eq('id', playlistId)
      .single();

    if (playlistError || !playlist) {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 404 });
    }

    if (playlist.userId !== session.user.id && session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Remove member
    const { error: deleteError } = await adminSupabase
      .from('PlaylistMember')
      .delete()
      .eq('id', memberId)
      .eq('playlistId', playlistId);

    if (deleteError) {
      logApiRequestError({
        method: request.method,
        url: request.url,
        path: '/api/playlists/[id]/members',
        status_code: 500,
        error: toErrorContext(deleteError),
        details: { action: 'remove_member_error', memberId }
      });
      return NextResponse.json({ error: 'Failed to remove member' }, { status: 500 });
    }

    logPlaylistSongRemoved({
      playlist_id: playlistId,
      song_id: memberId,
      user: { user_email: session.user.email || undefined },
      details: {
        action: 'member_removed',
        memberId
      }
    });

    await logUserAction('playlist.member.deleted', { playlist_id: playlistId, member_id: memberId });
    return NextResponse.json({
      success: true,
      message: 'Member removed successfully'
    });

  } catch (error) {
    logApiRequestError({
      method: request.method,
      url: request.url,
      path: '/api/playlists/[id]/members',
      status_code: 500,
      error: toErrorContext(error),
      details: { action: 'members_delete_error' }
    });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export const GET = withPlaylistLogging(GETHandler as any);
export const DELETE = withPlaylistLogging(DELETEHandler as any);