import { NextRequest, NextResponse } from "next/server";
import { adminSupabase as supabase } from "@/lib/supabase-admin";
import { escapeLike, parsePagination } from "@/lib/postgrest";
import { clientAddress, enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const MAX_QUERY_LENGTH = 100;

// /api/musics/search?q=...&page=1&limit=20
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(RATE_LIMITS.search, clientAddress(req.headers));
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().slice(0, MAX_QUERY_LENGTH);
  const { limit, offset } = parsePagination(searchParams.get("page"), searchParams.get("limit"), { maxPage: 1000 });
  const failed = () => NextResponse.json({ error: "Error searching songs" }, { status: 500 });

  if (!q) {
    const { data, error } = await supabase
      .from('Song')
      .select('id, title, slug, createdAt')
      .order('createdAt', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) return failed();
    return NextResponse.json({ songs: data || [], totalPages: 1 });
  }

  // Fuzzy + accent-insensitive search via pg_trgm + unaccent RPC functions.
  // Fallback to ilike if the RPC functions are not yet deployed.
  const [songsResult, countResult] = await Promise.all([
    supabase.rpc('search_songs', { q, lim: limit, offs: offset }),
    supabase.rpc('count_search_songs', { q }),
  ]);

  if (songsResult.error || countResult.error) {
    const pattern = `%${escapeLike(q)}%`;
    const { data, error, count } = await supabase
      .from('Song')
      .select('id, title, slug, createdAt', { count: 'exact' })
      .ilike('title', pattern)
      .order('createdAt', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) return failed();
    return NextResponse.json({ songs: data || [], totalPages: Math.ceil((count || 0) / limit) });
  }

  const total = Number(countResult.data) || 0;
  return NextResponse.json({ songs: songsResult.data || [], totalPages: Math.ceil(total / limit) });
}
