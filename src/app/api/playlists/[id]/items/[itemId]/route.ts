import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { getPlaylistAccess } from '@/lib/data/playlists';
import { isMissingFunction, isSafeId } from '@/lib/postgrest';
import { MAX_NOTE_LENGTH } from '@/lib/request-validation';
import { logUserAction } from '@/lib/logging-helpers';
import { withPlaylistLogging } from '@/lib/api-route-wrapper';
interface Params {
  id: string;
  itemId: string;
}

// PUT - Atualizar nota de um item da playlist
async function PUTHandler(
  request: NextRequest,
  { params }: { params: Promise<Params> }
) {
  try {
    const session = await getClerkSession();

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { id: playlistId, itemId } = await params;
    const body = await request.json().catch(() => null);
    const note = body?.note;
    if (note !== undefined && note !== null && (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH)) {
      return NextResponse.json({ error: `A nota pode ter no máximo ${MAX_NOTE_LENGTH} caracteres` }, { status: 400 });
    }

    const access = await getPlaylistAccess(playlistId, session.user);
    if (!access) {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 404 });
    }
    if (!access.canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    if (!isSafeId(itemId)) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    // Atualizar a nota (permitir null para remover)
    const { data: updatedItem, error: updateError } = await supabase
      .from('PlaylistItem')
      .update({ note: note || null })
      .eq('id', itemId)
      .eq('playlistId', playlistId)
      .select('id, note')
      .maybeSingle();

    if (updateError) throw updateError;
    if (!updatedItem) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    return NextResponse.json(updatedItem);

  } catch (error) {
    console.error('Error updating playlist item note:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/** Removes an item and renumbers the rest, atomically once the function exists. */
async function removePlaylistItem(playlistId: string, itemId: string) {
  const { error: rpcError } = await supabase.rpc('remove_playlist_item', { p_playlist_id: playlistId, p_item_id: itemId });
  if (!rpcError) return;
  if (!isMissingFunction(rpcError)) throw rpcError;

  const { error } = await supabase.from('PlaylistItem').delete().eq('id', itemId).eq('playlistId', playlistId);
  if (error) throw error;
  const { data: remaining, error: listError } = await supabase
    .from('PlaylistItem').select('id, order').eq('playlistId', playlistId).order('order', { ascending: true });
  if (listError) throw listError;
  for (const [index, item] of (remaining || []).entries()) {
    if (item.order === index + 1) continue;
    const { error: updateError } = await supabase.from('PlaylistItem').update({ order: index + 1 }).eq('id', item.id);
    if (updateError) throw updateError;
  }
}

// DELETE - Remover item da playlist
async function DELETEHandler(
  request: NextRequest,
  { params }: { params: Promise<Params> }
) {
  try {
    const session = await getClerkSession();

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: playlistId, itemId } = await params;

    const access = await getPlaylistAccess(playlistId, session.user);
    if (!access) {
      return NextResponse.json({ error: 'Playlist não encontrada' }, { status: 404 });
    }
    if (!access.canEdit) {
      return NextResponse.json(
        { error: 'Não autorizado. Apenas o proprietário ou editores podem remover músicas.' },
        { status: 403 }
      );
    }
    if (!isSafeId(itemId)) {
      return NextResponse.json({ error: 'Item não encontrado na playlist' }, { status: 404 });
    }

    // Verificar se o item existe e pertence à playlist
    const { data: item, error: itemError } = await supabase
      .from('PlaylistItem')
      .select('id, songId')
      .eq('id', itemId)
      .eq('playlistId', playlistId)
      .maybeSingle();

    if (itemError) throw itemError;
    if (!item) {
      return NextResponse.json({ error: 'Item não encontrado na playlist' }, { status: 404 });
    }

    await removePlaylistItem(playlistId, itemId);

    await logUserAction('playlist.song.deleted', { playlist_id: playlistId, item_id: itemId, song_id: item.songId });

    return NextResponse.json({ message: 'Música removida da playlist com sucesso' });

  } catch (error) {
    console.error('Erro ao remover item da playlist:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export const PUT = withPlaylistLogging(PUTHandler as any);
export const DELETE = withPlaylistLogging(DELETEHandler as any);
