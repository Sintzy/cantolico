import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { logCriticalAction } from '@/lib/api/request-log';
import { randomUUID } from 'crypto';
import { requireEmailVerification } from '@/lib/email';
import { invitePlaylistMember } from '@/lib/data/playlists';
import { fetchAllRows, firstOf } from '@/lib/postgrest';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { parseInviteEmails, parseVisibility, type Visibility } from '@/lib/request-validation';
import { parseOptionalText, ValidationError } from '@/lib/song-payload';
import { getVisibilityFlags, getVisibilityFromPlaylist } from '@/types/playlist';
import { extractUserContext, logUserCreate, logUserRead } from '@/lib/logging-helpers';
import { canCreatePlaylist, premiumRequiredResponse } from '@/lib/premium';
import { withRoute } from '@/lib/api/route';

// Public projection: owners are identified by name and picture, never by email.
const PLAYLIST_LIST_SELECT = `
  id,
  name,
  description,
  isPublic,
  visibility,
  userId,
  createdAt,
  updatedAt,
  User!Playlist_userId_fkey (
    id,
    name,
    image
  ),
  PlaylistItem(count)
`;

function toListEntry(playlist: any) {
  const visibility = playlist.visibility || getVisibilityFromPlaylist({ isPublic: playlist.isPublic });
  const { PlaylistItem, ...rest } = playlist;
  return {
    ...rest,
    isPrivate: visibility === 'PRIVATE',
    isNotListed: visibility === 'NOT_LISTED',
    user: playlist.User || null,
    items: [],
    members: [],
    _count: { items: firstOf<{ count: number }>(PlaylistItem)?.count || 0, members: 0 },
  };
}

export const GET = withRoute({ auth: 'public' }, async (request: NextRequest) => {
  try {
    const session = await getClerkSession();
    const { searchParams } = new URL(request.url);
    const userIdParam = searchParams.get('userId');
    const includePublic = searchParams.get('includePublic') === 'true';

    logUserRead(extractUserContext(request, session), {
      action: 'list_playlists',
      resource: 'playlist',
      method: request.method,
      path: '/api/playlists',
    });

    let ownerId: number | null = null;
    if (userIdParam) {
      ownerId = Number(userIdParam);
      if (!Number.isInteger(ownerId) || ownerId < 1) {
        return NextResponse.json({ error: 'userId inválido' }, { status: 400 });
      }
    } else if (session?.user?.id) {
      ownerId = session.user.id;
    } else if (!includePublic) {
      return NextResponse.json([]);
    }

    // Anyone but the owner sees PUBLIC only: NOT_LISTED is reachable by link, never listed.
    const ownList = ownerId !== null && ownerId === session?.user?.id;
    const playlists = await fetchAllRows((from, to) => {
      let query = supabase
        .from('Playlist')
        .select(PLAYLIST_LIST_SELECT)
        .order('updatedAt', { ascending: false })
        .order('id', { ascending: true });
      if (ownerId !== null) query = query.eq('userId', ownerId);
      if (!ownList) query = query.eq('visibility', 'PUBLIC');
      return query.range(from, to);
    });

    return NextResponse.json(playlists.map(toListEntry));
  } catch (error) {
    console.error('Error fetching playlists:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
});

export const POST = withRoute({
  auth: 'user',
  audit: { action: 'playlist_create', description: 'Criação de nova playlist' },
}, async (request: NextRequest, _context: unknown, session) => {
  const limited = await enforceRateLimit(RATE_LIMITS.playlistCreate, `user:${session.user.id}`);
  if (limited) return limited as NextResponse;

  let name: string;
  let description: string | null;
  let visibility: Visibility;
  let memberEmails: string[];
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new ValidationError('Pedido inválido');
    name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) throw new ValidationError('Nome da playlist é obrigatório');
    if (name.length > 100) throw new ValidationError('Nome da playlist deve ter no máximo 100 caracteres');
    description = parseOptionalText(body.description, 'Descrição', 500);
    visibility = parseVisibility(body.visibility ?? 'PRIVATE');
    memberEmails = parseInviteEmails(body.memberEmails, session.user.email);
  } catch (error) {
    if (error instanceof ValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }

  const emailVerificationResult = await requireEmailVerification(session.user.id);
  if (!emailVerificationResult.success) {
    return NextResponse.json({ error: emailVerificationResult.error }, { status: 403 });
  }

  const createGate = await canCreatePlaylist(session.user.id);
  if (!createGate.allowed) {
    return premiumRequiredResponse(
      'unlimited_playlists',
      `O plano gratuito permite criar até ${createGate.limit} playlists.`
    );
  }

  if (memberEmails.length) {
    const inviteLimited = await enforceRateLimit(RATE_LIMITS.invite, `user:${session.user.id}`, memberEmails.length);
    if (inviteLimited) return inviteLimited as NextResponse;
  }

  const { data: playlist, error } = await supabase
    .from('Playlist')
    .insert({
      id: randomUUID(),
      name,
      description,
      isPublic: getVisibilityFlags(visibility).isPublic,
      visibility,
      userId: session.user.id
    })
    .select(`
      id,
      name,
      description,
      isPublic,
      visibility,
      userId,
      createdAt,
      updatedAt,
      User!Playlist_userId_fkey (
        id,
        name,
        image
      )
    `)
    .single();

  if (error || !playlist) {
    throw new Error(`Supabase error: ${error?.message}`);
  }

  logUserCreate(extractUserContext(request, session), {
    action: 'create_playlist',
    resource: 'playlist',
    resourceId: playlist.id,
    method: request.method,
    path: '/api/playlists',
    newValue: { id: playlist.id, visibility },
    metadata: { invites: memberEmails.length },
  });

  let failedInvites = 0;
  for (const email of memberEmails) {
    const outcome = await invitePlaylistMember({ playlist, email, inviter: session.user });
    if (!outcome.ok) failedInvites += 1;
  }

  logCriticalAction('playlist_create', `Playlist criada: ${playlist.name}`, {
    playlistId: playlist.id,
    playlistName: playlist.name,
    isPublic: playlist.isPublic,
    hasDescription: !!playlist.description
  }, session, request);

  return NextResponse.json(
    { ...playlist, user: playlist.User || null, _count: { items: 0 }, failedInvites },
    { status: 201 }
  );
});

export const DELETE = withRoute({
  auth: 'user',
  audit: { action: 'playlists_bulk_delete', description: 'Eliminação em massa de playlists' },
}, async (request: NextRequest, _context: unknown, session) => {
  const { searchParams } = new URL(request.url);
  const deleteAll = searchParams.get('deleteAll') === 'true';

  if (!deleteAll) {
    return NextResponse.json({ error: 'Missing deleteAll parameter' }, { status: 400 });
  }

  try {
    // Primeiro, buscar todas as playlists do usuário
    const { data: userPlaylists, error: fetchError } = await supabase
      .from('Playlist')
      .select('id, name')
      .eq('userId', session.user.id);

    if (fetchError) {
      console.error('Error fetching user playlists:', fetchError);
      return NextResponse.json({ error: 'Failed to fetch playlists' }, { status: 500 });
    }

    if (!userPlaylists || userPlaylists.length === 0) {
      return NextResponse.json({ 
        success: true, 
        deletedCount: 0,
        message: 'Nenhuma playlist encontrada para eliminar'
      });
    }

    const playlistIds = userPlaylists.map(p => p.id);

    // Deletar todos os itens das playlists
    const { error: itemsError } = await supabase
      .from('PlaylistItem')
      .delete()
      .in('playlistId', playlistIds);

    if (itemsError) {
      console.error('Error deleting playlist items:', itemsError);
      return NextResponse.json({ error: 'Failed to delete playlist items' }, { status: 500 });
    }

    // Deletar todos os membros das playlists (ignorar erro se tabela não existir)
    try {
      await supabase
        .from('PlaylistMember')
        .delete()
        .in('playlistId', playlistIds);
    } catch (error) {
      console.warn('Warning deleting playlist members:', error);
    }

    // Finalmente, deletar todas as playlists
    const { error: playlistsError } = await supabase
      .from('Playlist')
      .delete()
      .eq('userId', session.user.id);

    if (playlistsError) {
      console.error('Error deleting playlists:', playlistsError);
      return NextResponse.json({ error: 'Failed to delete playlists' }, { status: 500 });
    }

    return NextResponse.json({ 
      success: true, 
      deletedCount: userPlaylists.length,
      message: `${userPlaylists.length} playlists eliminadas com sucesso`
    });

  } catch (error) {
    console.error('Error in bulk delete:', error);
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
});
