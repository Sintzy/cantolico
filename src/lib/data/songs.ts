import { cache } from 'react';

import { adminSupabase } from '@/lib/supabase-admin';
import { legacySongId } from '@/lib/legacy-song-slugs';
import { isPremiumState } from '@/lib/premium';
import { isSafeId } from '@/lib/postgrest';
import { isLikelySongId, normalizeSongIdentifier } from '@/lib/song-identifier';
import { parseMomentsFromPostgreSQL, parseTagsFromPostgreSQL } from '@/lib/utils';

/** Server-only song reads. */

const SONG_SELECT = `
  id, title, slug, moments, type, mainInstrument, capo, tags, author, createdAt, currentVersionId,
  SongVersion!Song_currentVersionId_fkey (
    id, sourcePdfKey, sourceText, mediaUrl, youtubeLink, spotifyLink, createdById,
    createdBy:User!SongVersion_createdById_fkey (name, role, plan, planStatus, premiumUntil)
  )
`;

export interface PublicSong {
  id: string;
  title: string;
  slug: string;
  type: 'ACORDES' | 'PARTITURA';
  mainInstrument: string;
  capo: number | null;
  author: string | null;
  createdAt: string | null;
  tags: string[];
  moments: string[];
  currentVersion: {
    id: string;
    sourceText: string | null;
    sourcePdfKey: string | null;
    mediaUrl: string | null;
    youtubeLink: string | null;
    spotifyLink: string | null;
    createdById: number | null;
    createdBy: { name: string | null; isPremium: boolean } | null;
  } | null;
}

export interface PublicSongFile {
  id: string;
  fileType: 'PDF' | 'AUDIO' | string;
  fileName: string;
  description: string | null;
  signedUrl: string;
}

const first = <T,>(value: T | T[] | null | undefined): T | null =>
  (Array.isArray(value) ? value[0] : value) ?? null;

/** Looks a song up by id or slug. Returns null when it does not exist; throws on database errors. */
export const getPublicSong = cache(async (identifier: string): Promise<PublicSong | null> => {
  const value = normalizeSongIdentifier(identifier);
  const lookups: Array<['id' | 'slug', string]> = isLikelySongId(value) ? [['id', value], ['slug', value]] : [['slug', value]];
  const moved = legacySongId(value);
  if (moved) lookups.push(['id', moved]);

  for (const [column, key] of lookups) {
    const { data, error } = await adminSupabase.from('Song').select(SONG_SELECT).eq(column, key).limit(1);
    if (error) throw new Error(`Song lookup failed: ${error.message}`);
    const row = data?.[0] as any;
    if (!row) continue;

    const { SongVersion, ...song } = row;
    const version: any = first(SongVersion);
    const author: any = first(version?.createdBy);
    return {
      ...song,
      tags: parseTagsFromPostgreSQL(song.tags),
      moments: parseMomentsFromPostgreSQL(song.moments),
      currentVersion: version && {
        ...version,
        createdBy: author && {
          name: author.name,
          isPremium: isPremiumState({
            role: author.role,
            plan: author.plan,
            status: author.planStatus,
            premiumUntil: author.premiumUntil,
          }),
        },
      },
    };
  }
  return null;
});

async function sign(key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  const { data, error } = await adminSupabase.storage.from('songs').createSignedUrl(key, 60 * 60);
  return error ? null : data?.signedUrl ?? null;
}

const FILE_EXTENSION = /\.(pdf|mp3|wav|ogg|m4a)$/i;

/**
 * Scores and recordings of a song, with short-lived signed URLs. Falls back to
 * the storage folder and then to the legacy columns for old songs.
 */
export async function getPublicSongFiles(song: PublicSong): Promise<PublicSongFile[]> {
  const version = song.currentVersion;
  if (!version) return [];

  const { data: rows, error } = await adminSupabase
    .from('SongFile')
    .select('id, fileType, fileName, description, fileKey, isPrincipal, uploadedAt')
    .eq('songVersionId', version.id)
    .order('isPrincipal', { ascending: false, nullsFirst: false })
    .order('uploadedAt', { ascending: false });
  if (error) throw new Error(`Song files lookup failed: ${error.message}`);

  let candidates: Array<Omit<PublicSongFile, 'signedUrl'> & { fileKey: string }> = (rows ?? []) as any;

  if (candidates.length === 0) {
    const { data: stored } = await adminSupabase.storage.from('songs').list(`songs/${song.id}`, { limit: 200 });
    candidates = (stored ?? [])
      .filter(file => !file.name.startsWith('.') && FILE_EXTENSION.test(file.name))
      .map(file => ({
        id: `storage-${file.name}`,
        fileType: file.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'AUDIO',
        fileName: file.name,
        description: file.name,
        fileKey: `songs/${song.id}/${file.name}`,
      }));
  }

  if (candidates.length === 0) {
    if (version.sourcePdfKey) {
      candidates.push({ id: 'legacy-pdf', fileType: 'PDF', fileName: 'Partitura.pdf', description: 'Partitura', fileKey: version.sourcePdfKey });
    }
    if (version.mediaUrl) {
      candidates.push({ id: 'legacy-audio', fileType: 'AUDIO', fileName: 'Audio.mp3', description: 'Áudio', fileKey: version.mediaUrl });
    }
  }

  const signed = await Promise.all(
    candidates
      .filter(file => !file.fileName.startsWith('.') && !file.fileName.endsWith('.json'))
      .map(async ({ fileKey, ...file }) => ({ ...file, signedUrl: await sign(fileKey) })),
  );
  return signed.filter((file): file is PublicSongFile => file.signedUrl !== null);
}

/**
 * Looks a song up by id, then by slug, without building filter strings.
 * `anySlug` also accepts slugs outside the id alphabet (old public links).
 */
export async function findSongByIdOrSlug<T = { id: string; currentVersionId: string | null }>(
  identifier: unknown,
  select = 'id, currentVersionId',
  { anySlug = false } = {},
): Promise<{ song: T | null; error: { message: string; code?: string } | null }> {
  if (typeof identifier !== 'string') return { song: null, error: null };
  const value = normalizeSongIdentifier(identifier);
  if (!anySlug && !isSafeId(value)) return { song: null, error: null };

  // Legacy ids are not all uuid/cuid shaped, so both columns are tried for safe values.
  const columns: Array<'id' | 'slug'> = isLikelySongId(value)
    ? ['id', 'slug']
    : anySlug ? ['slug'] : ['slug', 'id'];
  let firstError: { message: string; code?: string } | null = null;
  for (const column of columns) {
    const { data, error } = await adminSupabase.from('Song').select(select).eq(column, value).limit(1);
    if (error) firstError ??= error;
    else if (data?.[0]) return { song: data[0] as T, error: null };
  }
  return { song: null, error: firstError };
}

/** Whether a song other than `excludeId` already uses `slug`. Throws on database errors. */
export async function isSongSlugTaken(slug: string, excludeId?: string): Promise<boolean> {
  let query = adminSupabase.from('Song').select('id').eq('slug', slug);
  if (excludeId) query = query.neq('id', excludeId);
  const { data, error } = await query.limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}
