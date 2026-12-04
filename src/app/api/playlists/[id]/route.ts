import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logApiRequestError, logForbiddenAccess, toErrorContext, logPlaylistUpdated, logUserAction } from '@/lib/logging-helpers';

import type { ClerkSession } from '@/lib/api-middleware';
import { withRoute } from '@/lib/api/route';
import { isOwnerOrAdmin } from '@/lib/auth/roles';

async function DELETEHandler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
  session: ClerkSession,
) {
  try {
    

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

  if (!isOwnerOrAdmin(playlist.userId, session.user)) {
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
  { params }: { params: Promise<{ id: string }> },
  session: ClerkSession,
) {
  try {

    const { id } = await params;
    const playlistId = id;
    const body = await request.json();

    const {
      name,
      description,
      isPublic,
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

    // Verificar se a playlist existe e se pode ser editada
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

    if (!isOwnerOrAdmin(playlist.userId, session.user)) {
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
export const DELETE = withRoute({ auth: 'user', deny: { unauthenticated: { status: 401, error: 'Authentication required' } } }, DELETEHandler);
export const PATCH = withRoute({ auth: 'user', deny: { unauthenticated: { status: 401, error: 'Unauthorized' } } }, PATCHHandler);
