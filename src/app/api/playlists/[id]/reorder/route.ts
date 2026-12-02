import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logUserAction } from '@/lib/logging-helpers';
import { withPlaylistLogging } from '@/lib/api-route-wrapper';
import { getClerkSession } from '@/lib/api-middleware';
import { getPlaylistAccess } from '@/lib/data/playlists';
import { chunk, fetchAllRows, isMissingFunction } from '@/lib/postgrest';
import { parseReorderItems } from '@/lib/request-validation';
import { ValidationError } from '@/lib/song-payload';
interface Params {
  id: string;
}

// PUT - Reordenar músicas na playlist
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

    const { id: playlistId } = await params;
    const body = await request.json().catch(() => null);
    const items = parseReorderItems(body?.items);

    const access = await getPlaylistAccess(playlistId, session.user);
    if (!access) {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 404 });
    }
    if (!access.canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const existing = await fetchAllRows<{ id: string; order: number }>((from, to) => supabase
      .from('PlaylistItem').select('id, order').eq('playlistId', playlistId).order('id').range(from, to));
    const previous = new Map(existing.map((item) => [item.id, item.order]));
    if (items.some((item) => !previous.has(item.id))) {
      return NextResponse.json({ error: 'A playlist foi alterada. Atualiza a página e tenta novamente.' }, { status: 409 });
    }

    const { error: rpcError } = await supabase.rpc('reorder_playlist_items', {
      p_playlist_id: playlistId, p_items: items,
    });
    if (rpcError) {
      if (!isMissingFunction(rpcError)) throw rpcError;
      // Before the migration: update one by one and restore the old order on failure.
      const apply = (list: Array<{ id: string; order: number }>) => Promise.all(list.map((item) =>
        supabase.from('PlaylistItem').update({ order: item.order }).eq('id', item.id).eq('playlistId', playlistId)));
      for (const group of chunk(items, 25)) {
        const failed = (await apply(group)).find((result) => result.error);
        if (failed) {
          await apply(items.map((item) => ({ id: item.id, order: previous.get(item.id)! })));
          throw failed.error;
        }
      }
    }

    // Retornar os items reordenados
    await logUserAction('playlist.reordered', { playlist_id: playlistId });
    return NextResponse.json({
      success: true,
      message: 'Ordem atualizada com sucesso'
    });

  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error reordering playlist items:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export const PUT = withPlaylistLogging(PUTHandler as any);
