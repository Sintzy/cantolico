/** Server-only: looks a song up by id, then by slug, without building filter strings. */
import { adminSupabase } from '@/lib/supabase-admin';
import { isSafeId } from '@/lib/postgrest';
import { isLikelySongId, normalizeSongIdentifier } from '@/lib/song-identifier';

export async function findSongByIdOrSlug<T = { id: string; currentVersionId: string | null }>(
  identifier: unknown,
  select = 'id, currentVersionId',
): Promise<{ song: T | null; error: { message: string; code?: string } | null }> {
  if (typeof identifier !== 'string') return { song: null, error: null };
  const value = normalizeSongIdentifier(identifier);
  if (!isSafeId(value)) return { song: null, error: null };

  // Legacy ids are not all uuid/cuid shaped, so both columns are always tried.
  const columns = isLikelySongId(value) ? (['id', 'slug'] as const) : (['slug', 'id'] as const);
  let firstError: { message: string; code?: string } | null = null;
  for (const column of columns) {
    const { data, error } = await adminSupabase.from('Song').select(select).eq(column, value).limit(1);
    if (error) firstError ??= error;
    else if (data?.[0]) return { song: data[0] as T, error: null };
  }
  return { song: null, error: firstError };
}
