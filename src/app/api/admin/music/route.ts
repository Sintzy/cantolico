import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logUserAction } from '@/lib/logging-helpers';
import { escapeLike, isSafeId, parsePagination } from '@/lib/postgrest';
import { countSongReferences, deleteSong } from '@/lib/song-deletion';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { withRoute } from '@/lib/api/route';
import { denyAll } from '@/lib/admin-auth';
const NOT_AUTHORIZED = denyAll({ status: 401, error: 'Não autorizado' });

/** Which of these users have a ban as their latest moderation record. Only decorates the list. */
async function bannedUserIds(userIds: number[]): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  const { data, error } = await supabase
    .from('UserModeration')
    .select('userId, status')
    .in('userId', [...new Set(userIds)])
    .order('moderatedAt', { ascending: false });
  if (error) {
    console.error('Error fetching author moderation:', { code: error.code });
    return new Set();
  }
  const latest = new Map<number, string>();
  for (const row of data ?? []) if (!latest.has(row.userId)) latest.set(row.userId, row.status);
  return new Set([...latest].filter(([, status]) => status === 'BANNED').map(([id]) => id));
}

async function GETHandler(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const { page, limit, offset } = parsePagination(searchParams.get('page'), searchParams.get('limit'), { defaultLimit: 10 });
    const search = (searchParams.get('search') || '').slice(0, 100);
    const type = searchParams.get('type') || '';

    // Construir query base 
    let query = supabase
      .from('Song')
      .select(`
        id,
        title,
        slug,
        type,
        mainInstrument,
        moments,
        tags,
        createdAt,
        updatedAt,
        currentVersion:SongVersion!Song_currentVersionId_fkey (
          id,
          versionNumber,
          createdById,
          createdAt,
          lyricsPlain,
          author:User!SongVersion_createdById_fkey (
            id,
            name,
            email,
            role,
            image
          )
        )
      `, { count: 'exact' })
      .order('createdAt', { ascending: false })
      .range(offset, offset + limit - 1);

    // Aplicar filtros
    if (search) {
      query = query.ilike('title', `%${escapeLike(search)}%`);
    }

    if (type && type !== '') {
      query = query.eq('type', type);
    }

    const { data: songs, error, count } = await query;

    if (error) {
      console.error('Error fetching songs:', { code: error.code });
      return NextResponse.json({ error: 'Erro ao buscar músicas' }, { status: 500 });
    }

    const totalPages = Math.ceil((count || 0) / limit);

    const banned = await bannedUserIds((songs || []).flatMap(song => {
      const version = Array.isArray(song.currentVersion) ? song.currentVersion[0] : song.currentVersion;
      return version?.createdById ?? [];
    }));

    // Mapear dados para incluir informações do autor
    const formattedSongs = (songs || []).map(song => {
      const currentVersion = Array.isArray(song.currentVersion) ? song.currentVersion[0] : song.currentVersion;
      let author = null;
      
      if (currentVersion?.author) {
        author = Array.isArray(currentVersion.author) ? currentVersion.author[0] : currentVersion.author;
      }
      
      return {
        ...song,
        // Mapear o autor da versão atual como autor principal
        author: author ? { ...author, banned: banned.has(author.id) } : {
          id: 'unknown',
          name: 'Utilizador desconhecido',
          email: '',
          role: 'USER'
        },
        // Incluir informações da versão atual para compatibilidade
        currentVersion: currentVersion,
        // Adicionar campos de compatibilidade
        artist: (author && typeof author === 'object' && 'name' in author) ? author.name : 'Artista desconhecido',
        lyrics: currentVersion?.lyricsPlain || ''
      };
    });

    return NextResponse.json({
      songs: formattedSongs,
      pagination: {
        currentPage: page,
        totalPages,
        totalCount: count || 0,
        hasNext: page < totalPages,
        hasPrev: page > 1
      }
    });

  } catch (error) {
    console.error('Error in admin music API:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

async function DELETEHandler(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const songId = body?.songId;
    if (!isSafeId(songId)) {
      return NextResponse.json({ error: 'ID da música não fornecido' }, { status: 400 });
    }

    // Checked first: masses must never lose songs as a side effect of this screen.
    const references = await countSongReferences(songId);
    if (references.mass_items > 0 || references.mass_template_items > 0) {
      return NextResponse.json({
        error: `A música é usada em ${references.mass_items + references.mass_template_items} entradas de missas ou modelos. Remove-a primeiro.`,
        references,
      }, { status: 409 });
    }

    const { count: favoritesDeleted } = await supabase
      .from('Star').select('*', { count: 'exact', head: true }).eq('songId', songId);
    const { versionsDeleted } = await deleteSong(songId, { removeMassReferences: false });

    await revalidateSongs();
    await logUserAction('song.deleted', { song_id: songId });
    return NextResponse.json({
      success: true,
      details: { versionsDeleted, favoritesDeleted: favoritesDeleted || 0 },
    });
  } catch (error) {
    console.error('Erro ao eliminar música:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Erro interno ao eliminar música' }, { status: 500 });
  }
}

export const GET = withRoute({ auth: 'reviewer', deny: NOT_AUTHORIZED }, GETHandler);
export const DELETE = withRoute({ auth: 'reviewer', deny: NOT_AUTHORIZED }, DELETEHandler);
