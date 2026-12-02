import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logApiRequestError, logForbiddenAccess, toErrorContext, logPlaylistUpdated, logUserAction } from '@/lib/logging-helpers';
import { withPlaylistLogging } from '@/lib/api-route-wrapper';

import { getClerkSession } from '@/lib/api-middleware';
import { getPlaylistAccess } from '@/lib/data/playlists';
import { fetchAllRows, firstOf, isSafeId } from '@/lib/postgrest';
import { parseVisibility } from '@/lib/request-validation';
import { ValidationError } from '@/lib/song-payload';
async function GETHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    const { id: playlistId } = await params;

    const access = await getPlaylistAccess(playlistId, session?.user);
    if (!access) {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 404 });
    }
    if (!access.canView) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const [{ data: owner }, items] = await Promise.all([
      supabase.from('User').select('id, name, image').eq('id', access.playlist.userId).maybeSingle(),
      fetchAllRows<any>((from, to) => supabase
        .from('PlaylistItem')
        .select(`
          id, order, songId, addedById, note, createdAt,
          Song (
            id, title, slug, currentVersionId,
            SongVersion!Song_currentVersionId_fkey (id, versionNumber, sourceText, lyricsPlain, renderedHtml),
            Star(count)
          )
        `)
        .eq('playlistId', playlistId)
        .order('order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)),
    ]);

    const addedByIds = [...new Set(items.map((item) => item.addedById).filter(Boolean))];
    const songIds = [...new Set(items.map((item) => item.songId))];
    const [users, ownStars] = await Promise.all([
      addedByIds.length
        ? supabase.from('User').select('id, name, image').in('id', addedByIds)
        : Promise.resolve({ data: [] as any[] }),
      session?.user?.id && songIds.length
        ? fetchAllRows<{ songId: string }>((from, to) => supabase
            .from('Star').select('songId').eq('userId', session.user.id).order('songId').range(from, to))
        : Promise.resolve([] as Array<{ songId: string }>),
    ]);
    const starred = new Set(ownStars.map((star) => star.songId));

    // Member addresses are visible to the owner, admins and accepted members.
    let members: any[] | undefined;
    if (access.canManage || access.isMember) {
      const { data, error } = await supabase
        .from('PlaylistMember')
        .select('id, userEmail, role, status, invitedAt, acceptedAt')
        .eq('playlistId', playlistId)
        .order('invitedAt', { ascending: false });
      if (error) throw error;
      members = data || [];
    }

    return NextResponse.json({
      ...access.playlist,
      user: owner || null,
      members,
      items: items.map(({ Song, ...item }) => {
        const song = firstOf<any>(Song);
        const starCount = firstOf<{ count: number }>(song?.Star)?.count || 0;
        return {
          ...item,
          song: song ? {
            id: song.id,
            title: song.title,
            slug: song.slug,
            currentVersionId: song.currentVersionId,
            currentVersion: firstOf(song.SongVersion),
            _count: { stars: starCount },
            starCount,
            isStarred: starred.has(item.songId),
          } : null,
          addedBy: (users.data || []).find((user: any) => user.id === item.addedById) || null
        };
      })
    }, { headers: { 'Cache-Control': 'private, no-store' } });

  } catch (error) {
    console.error('Error fetching playlist:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function PUTHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const { id: playlistId } = await params;
    if (!isSafeId(playlistId)) {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 404 });
    }
    const body = await request.json().catch(() => ({}));
    const { name, description, isPublic, visibility } = body;
    if (
      (name !== undefined && (typeof name !== 'string' || name.trim().length > 100))
      || (description !== undefined && description !== null && (typeof description !== 'string' || description.length > 500))
    ) {
      return NextResponse.json({ error: 'Nome (máx. 100) ou descrição (máx. 500) inválidos' }, { status: 400 });
    }

    // Obter informações de IP e User-Agent para logs
    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
    const userAgent = request.headers.get('user-agent') || 'unknown';

    // Verificar se é o dono da playlist
    const { data: playlist, error: checkError } = await supabase
      .from('Playlist')
      .select('userId, name, description, isPublic, visibility')
      .eq('id', playlistId)
      .single();

    if (checkError || !playlist) {
      await logApiRequestError({
        method: request.method,
        url: request.url,
        path: `/api/playlists/${playlistId}`,
        status_code: 404,
        user: { user_id: session.user.id, user_email: session.user.email || undefined },
        error: toErrorContext(null),
        details: { playlistId, action: 'playlist_edit_not_found', entity: 'playlist' }
      });
      return NextResponse.json(
        { error: 'Playlist not found' },
        { status: 404 }
      );
    }

  if (playlist.userId !== session.user.id && session.user.role !== 'ADMIN') {
      await logForbiddenAccess({
        event_type: 'forbidden_access',
        resource: `/api/playlists/${playlistId}`,
        user: { user_id: session.user.id, user_email: session.user.email || undefined, user_role: session.user.role },
        network: { ip_address: ip, user_agent: userAgent || undefined },
        details: { playlistId, playlistOwnerId: playlist.userId, action: 'playlist_edit_unauthorized' }
      });
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    // Determinar visibilidade final
    const finalVisibility = parseVisibility(visibility || (isPublic !== undefined ? (isPublic ? 'PUBLIC' : 'PRIVATE') : playlist.visibility || 'PRIVATE'));
    const finalIsPublic = finalVisibility === 'PUBLIC';

    if (!name?.trim()) {
      await logApiRequestError({
          method: request.method,
          url: request.url,
          path: `/api/playlists/${playlistId}`,
          status_code: 400,
          user: { user_id: session.user.id, user_email: session.user.email || undefined },
          error: toErrorContext(null),
          details: { playlistId, action: 'playlist_edit_no_name' }
        });
      return NextResponse.json(
        { error: 'Nome da playlist é obrigatório' },
        { status: 400 }
      );
    }

    const { data: updatedPlaylist, error: updateError } = await supabase
      .from('Playlist')
      .update({
        name: name.trim(),
        description: description?.trim() || null,
        visibility: finalVisibility,
        isPublic: finalIsPublic
      })
      .eq('id', playlistId)
      .select(`
        id,
        name,
        description,
        visibility,
        isPublic,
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

    if (updateError || !updatedPlaylist) {
      logApiRequestError({
        method: request.method,
        url: request.url,
        path: `/api/playlists/${playlistId}`,
        status_code: 500,
        user: { user_id: session.user.id, user_email: session.user.email || undefined },
        error: toErrorContext(updateError),
        details: { playlistId, action: 'playlist_edit_error' }
      });
      throw new Error(`Supabase error: ${updateError?.message}`);
    }

    // Buscar contagem de itens
    const { count: itemCount } = await supabase
      .from('PlaylistItem')
      .select('*', { count: 'exact', head: true })
      .eq('playlistId', playlistId);

    // Reformatar dados para manter compatibilidade
    const formattedPlaylist = {
      ...updatedPlaylist,
      user: updatedPlaylist.User || null,
      _count: {
        items: itemCount || 0
      }
    };

    await logUserAction('playlist.updated', { playlist_id: playlistId, name: updatedPlaylist.name });
    return NextResponse.json(formattedPlaylist);

  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error updating playlist:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

async function DELETEHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const { id } = await params;
    const playlistId = id;

    // Obter informações de IP e User-Agent para logs
    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
    const userAgent = request.headers.get('user-agent') || 'unknown';

    // Verificar se é o dono da playlist
    const { data: playlist, error: checkError } = await supabase
      .from('Playlist')
      .select('userId, name, isPublic')
      .eq('id', playlistId)
      .single();

    if (checkError || !playlist) {
      await logApiRequestError({
        method: request.method,
        url: request.url,
        path: `/api/playlists/${playlistId}`,
        status_code: 404,
        user: { user_id: session.user.id, user_email: session.user.email || undefined },
        error: toErrorContext(null),
        details: { playlistId, action: 'playlist_delete_not_found', entity: 'playlist' }
      });
      return NextResponse.json(
        { error: 'Playlist not found' },
        { status: 404 }
      );
    }

  if (playlist.userId !== session.user.id && session.user.role !== 'ADMIN') {
      await logForbiddenAccess({
        event_type: 'forbidden_access',
        resource: `/api/playlists/${playlistId}`,
        user: { user_id: session.user.id, user_email: session.user.email || undefined, user_role: session.user.role },
        network: { ip_address: ip, user_agent: userAgent || undefined },
        details: { playlistId, playlistOwnerId: playlist.userId, action: 'playlist_delete_unauthorized' }
      });
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    const { error: deleteError } = await supabase
      .from('Playlist')
      .delete()
      .eq('id', playlistId);

    if (deleteError) {
      await logApiRequestError({
        method: request.method,
        url: request.url,
        path: `/api/playlists/${playlistId}`,
        status_code: 500,
        user: { user_id: session.user.id, user_email: session.user.email || undefined },
        error: toErrorContext(deleteError),
        details: { playlistId, playlistName: playlist.name, error: deleteError.message, action: 'playlist_delete_error' }
      });
      throw new Error(`Supabase error: ${deleteError.message}`);
    }

    await logUserAction('playlist.deleted', { playlist_id: playlistId });
    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error deleting playlist:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

async function PATCHHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { id } = await params;
    const playlistId = id;
    const body = await request.json();

    const {
      name,
      description,
      isPublic,
      isPrivate,
      isNotListed
    } = body;

    // Validar dados
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { error: 'Nome da playlist é obrigatório' },
        { status: 400 }
      );
    }

    if (name.trim().length > 100) {
      return NextResponse.json(
        { error: 'Nome da playlist deve ter no máximo 100 caracteres' },
        { status: 400 }
      );
    }

    if (description !== undefined && description !== null && (typeof description !== 'string' || description.length > 500)) {
      return NextResponse.json(
        { error: 'Descrição deve ter no máximo 500 caracteres' },
        { status: 400 }
      );
    }

    // Verificar se a playlist existe e se o usuário é o dono
    const { data: playlist, error: checkError } = await supabase
      .from('Playlist')
      .select('userId, name')
      .eq('id', playlistId)
      .single();

    if (checkError || !playlist) {
      return NextResponse.json(
        { error: 'Playlist não encontrada' },
        { status: 404 }
      );
    }

    if (playlist.userId !== session.user.id) {
      return NextResponse.json(
        { error: 'Sem permissão para editar esta playlist' },
        { status: 403 }
      );
    }

    // Determinar visibilidade
    let visibility = 'PRIVATE';
    if (isPublic) {
      visibility = 'PUBLIC';
    } else if (isNotListed) {
      visibility = 'NOT_LISTED';
    }

    // Atualizar playlist (isPublic is always derived from visibility)
    const { data: updatedPlaylist, error: updateError } = await supabase
      .from('Playlist')
      .update({
        name: name.trim(),
        description: description?.trim() || null,
        isPublic: visibility === 'PUBLIC',
        visibility: visibility,
        updatedAt: new Date().toISOString()
      })
      .eq('id', playlistId)
      .select(`
        id,
        name,
        description,
        isPublic,
        visibility,
        userId,
        createdAt,
        updatedAt
      `)
      .single();

    if (updateError) {
      console.error('Error updating playlist:', updateError);
      return NextResponse.json(
        { error: 'Erro ao atualizar playlist' },
        { status: 500 }
      );
    }

    // Log da atualização
    logPlaylistUpdated({
      playlist_id: playlistId,
      name: updatedPlaylist.name,
      user: { user_id: session.user.id, user_email: session.user.email || undefined },
      details: {
        visibility: updatedPlaylist.visibility,
        action: 'playlist_updated',
        entity: 'playlist'
      }
    });

    await logUserAction('playlist.updated', { playlist_id: playlistId, name: updatedPlaylist.name });
    return NextResponse.json(updatedPlaylist);

  } catch (error) {
    console.error('Error updating playlist:', error);
    logApiRequestError({
      method: 'PATCH',
      url: '',
      path: '/api/playlists/[id]',
      status_code: 500,
      error: toErrorContext(error),
      details: { action: 'playlist_update_error' }
    });
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}

export const GET = withPlaylistLogging(GETHandler as any);
export const PUT = withPlaylistLogging(PUTHandler as any);
export const DELETE = withPlaylistLogging(DELETEHandler as any);
export const PATCH = withPlaylistLogging(PATCHHandler as any);
