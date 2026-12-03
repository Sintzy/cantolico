import { NextRequest, NextResponse } from "next/server";
import { getSongIndex } from "@/lib/data/song-index";
import { parsePagination } from "@/lib/postgrest";
import { clientAddress, enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { searchSongs } from "@/lib/song-search";
import { withRoute } from '@/lib/api/route';
import { logOperation } from '@/lib/logging-helpers';
import { LogCategory } from '@/types/logging';

const MAX_QUERY_LENGTH = 100;

// /api/musics/search?q=...&momento=ENTRADA&page=1&limit=20
async function handleGET(req: NextRequest) {
  const limited = await enforceRateLimit(RATE_LIMITS.search, clientAddress(req.headers));
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().slice(0, MAX_QUERY_LENGTH);
  const moment = searchParams.get("momento");
  const { limit, offset } = parsePagination(searchParams.get("page"), searchParams.get("limit"), { maxPage: 1000, maxLimit: 500 });

  try {
    const results = searchSongs(await getSongIndex(), q, { moment });
    // The text searched is not logged: only whether the catalogue answered it.
    if (q) logOperation("search", "ok", { results: results.length, zero_results: results.length === 0, moment }, LogCategory.SONG);
    return NextResponse.json({ songs: results.slice(offset, offset + limit), totalPages: Math.ceil(results.length / limit) });
  } catch (error) {
    console.error("[SONG_SEARCH]", { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: "Error searching songs" }, { status: 500 });
  }
}

export const GET = withRoute({ auth: 'public' }, handleGET);
