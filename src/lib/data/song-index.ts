import { unstable_cache } from 'next/cache';

import { toLyricsText } from '@/lib/music';
import type { IndexedSong } from '@/lib/song-search';
import { adminSupabase } from '@/lib/supabase-admin';
import { parseMomentsFromPostgreSQL, parseTagsFromPostgreSQL } from '@/lib/utils';

/** Server-only: what the search looks through. Public data, shared between visitors. */

// Must not exceed PostgREST's max_rows (1000 by default).
const PAGE = 1000;

async function loadSongIndex(): Promise<IndexedSong[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await adminSupabase
      .from('Song')
      .select('id, title, slug, author, tags, moments, createdAt, SongVersion!Song_currentVersionId_fkey (sourceText)')
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    // A failed lookup throws, so it is never cached.
    if (error) throw new Error(`Song index lookup failed: ${error.message}`);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) break;
  }

  return rows.map(row => {
    const version = Array.isArray(row.SongVersion) ? row.SongVersion[0] : row.SongVersion;
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      author: row.author,
      createdAt: row.createdAt,
      tags: parseTagsFromPostgreSQL(row.tags),
      moments: parseMomentsFromPostgreSQL(row.moments),
      lyrics: toLyricsText(version?.sourceText ?? ''),
    };
  });
}

export const getSongIndex = unstable_cache(loadSongIndex, ['song-search-index'], { revalidate: 300, tags: ['songs'] });
