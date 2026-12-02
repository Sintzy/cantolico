import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { adminSupabase } from '@/lib/supabase-admin';
import { boundedInt } from '@/lib/query-params';
import { escapeLikePattern } from '@/lib/mass-collaboration';

export async function GET(request: NextRequest) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const page = boundedInt(searchParams.get('page'), 1, 100_000);
    const limit = boundedInt(searchParams.get('limit'), 20, 100);
    const search = escapeLikePattern(searchParams.get('search')?.trim().slice(0, 100) || '');

    const offset = (page - 1) * limit;

    // Buscar playlists com dados do criador (usando adminSupabase para performance)
    let playlistsQuery = adminSupabase
      .from('Playlist')
      .select(`
        id,
        name,
        description,
        isPublic,
        createdAt,
        updatedAt,
        userId,
        user:User!Playlist_userId_fkey(
          id,
          name,
          email,
          image
        ),
        PlaylistItem(count)
      `, { count: 'exact' })
      .range(offset, offset + limit - 1)
      .order('createdAt', { ascending: false });

    // Apply search filter
    if (search) {
      playlistsQuery = playlistsQuery.ilike('name', `%${search}%`);
    }

    const { data: playlists, error: playlistsError, count: totalCount } = await playlistsQuery;

    if (playlistsError) {
      console.error('Error fetching playlists:', { code: playlistsError.code });
      return NextResponse.json({ error: 'Erro ao carregar playlists' }, { status: 500 });
    }

    // Enrich playlists with counts
    const playlistsWithData = (playlists || []).map((playlist: any) => ({
      ...playlist,
      _count: { items: playlist.PlaylistItem?.[0]?.count || 0 }
    }));

    const totalPages = Math.ceil((totalCount || 0) / limit);

    return NextResponse.json({
      playlists: playlistsWithData,
      totalCount: totalCount || 0,
      totalPages,
      currentPage: page
    });

  } catch (error) {
    console.error('Error in admin playlists API:', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const body = await request.json().catch(() => null);
    const playlistId = body?.playlistId;

    if (!playlistId) {
      return NextResponse.json({ error: 'ID da playlist é obrigatório' }, { status: 400 });
    }

    // Delete playlist (cascade will handle playlist songs)
    const { error } = await adminSupabase
      .from('Playlist')
      .delete()
      .eq('id', playlistId);

    if (error) {
      console.error('Error deleting playlist:', { code: error.code });
      return NextResponse.json({ error: 'Erro ao eliminar playlist' }, { status: 500 });
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error deleting playlist:', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
