import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { withRoute } from '@/lib/api/route';
import { fetchAllRows, isSafeId } from '@/lib/postgrest';

/**
 * OTIMIZAÇÃO: Endpoint batch para obter stars de múltiplas músicas de uma vez
 * Reduz N requests individuais para 1 único request
 * 
 * POST /api/songs/stars/batch
 * Body: { songIds: string[] }
 * Response: { stars: { [songId: string]: { starCount: number, isStarred: boolean } } }
 */
export const POST = withRoute({ auth: 'public', sameOrigin: true }, async (request: NextRequest) => {
  try {
    const session = await getClerkSession();
    const userId = session?.user?.id;

    // Parse body
    const body = await request.json().catch(() => null);
    const songIds = body?.songIds;

    if (!Array.isArray(songIds) || songIds.length === 0) {
      return NextResponse.json(
        { error: 'songIds array is required' },
        { status: 400 }
      );
    }

    // Limitar a 100 músicas por request para evitar overload
    if (songIds.length > 100) {
      return NextResponse.json(
        { error: 'Maximum 100 songs per request' },
        { status: 400 }
      );
    }

    if (!songIds.every(isSafeId)) {
      return NextResponse.json({ error: 'Invalid songIds' }, { status: 400 });
    }

    // OTIMIZADO: Buscar contagens de stars para todas as músicas de uma vez
    // Read in ranges: popular songs can exceed the server's row cap.
    const starCounts = await fetchAllRows<{ songId: string }>((from, to) => supabase
      .from('Star')
      .select('songId')
      .in('songId', songIds)
      .order('songId')
      .order('userId')
      .range(from, to));

    // Contar stars por música
    const starCountMap: { [key: string]: number } = {};
    starCounts.forEach((star) => {
      starCountMap[star.songId] = (starCountMap[star.songId] || 0) + 1;
    });

    // Se usuário está logado, buscar quais músicas ele deu star
    let userStarredSongs: Set<string> = new Set();
    if (userId) {
      const { data: userStars, error: userStarError } = await supabase
        .from('Star')
        .select('songId')
        .eq('userId', userId)
        .in('songId', songIds);

      if (userStarError) {
        throw userStarError;
      }

      userStarredSongs = new Set((userStars || []).map(s => s.songId));
    }

    // Montar resultado
    const stars: { [key: string]: { starCount: number; isStarred: boolean } } = {};
    songIds.forEach((songId: string) => {
      stars[songId] = {
        starCount: starCountMap[songId] || 0,
        isStarred: userStarredSongs.has(songId)
      };
    });

    return NextResponse.json({ stars });

  } catch (error) {
    console.error('Error in batch star fetch:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});
