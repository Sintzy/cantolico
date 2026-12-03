/**
 * Every published song with its quality checks, for the Studio library and
 * "Onde podes ajudar". Read in pages so large catalogues still load.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseMomentsFromPostgreSQL, parseTagsFromPostgreSQL } from '@/lib/utils';
import { songHealth, type CheckId } from './health';

export interface LibrarySong {
  id: string;
  title: string;
  slug: string | null;
  type: string;
  updatedAt: string | null;
  score: number;
  missing: CheckId[];
}

const PAGE = 500;
const CHUNK = 100;

async function readAll<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) throw new Error(`Library lookup failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

async function inChunks<T>(ids: string[], read: (ids: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let start = 0; start < ids.length; start += CHUNK) {
    const { data, error } = await read(ids.slice(start, start + CHUNK));
    if (error) throw new Error(`Library lookup failed: ${error.message}`);
    rows.push(...(data ?? []));
  }
  return rows;
}

export async function loadLibrary(db: SupabaseClient): Promise<LibrarySong[]> {
  const songs = await readAll<any>((from, to) => db
    .from('Song')
    .select('id, title, slug, type, author, mainInstrument, capo, moments, tags, currentVersionId, updatedAt')
    .order('title', { ascending: true })
    .range(from, to));

  const versionIds = songs.map(song => song.currentVersionId).filter(Boolean) as string[];
  const [versions, audio] = await Promise.all([
    inChunks<any>(versionIds, ids => db.from('SongVersion').select('id, sourceText, keyOriginal, mediaUrl, youtubeLink, spotifyLink').in('id', ids)),
    inChunks<any>(versionIds, ids => db.from('SongFile').select('songVersionId').eq('fileType', 'AUDIO').in('songVersionId', ids)),
  ]);
  const versionById = new Map(versions.map(version => [version.id, version]));
  const withAudio = new Set(audio.map(file => file.songVersionId));

  return songs.map(song => {
    const version = versionById.get(song.currentVersionId) ?? {};
    const { score, missing } = songHealth({
      title: song.title ?? '',
      author: song.author ?? '',
      type: song.type,
      instrument: song.mainInstrument ?? '',
      capo: song.capo || 0,
      moments: parseMomentsFromPostgreSQL(song.moments),
      tags: parseTagsFromPostgreSQL(song.tags),
      markdown: version.sourceText ?? '',
      keyOriginal: version.keyOriginal ?? '',
      mediaUrl: version.mediaUrl ?? '',
      youtubeLink: version.youtubeLink ?? '',
      spotifyLink: version.spotifyLink ?? '',
    }, { hasAudio: withAudio.has(song.currentVersionId) });
    return { id: song.id, title: song.title, slug: song.slug ?? null, type: song.type, updatedAt: song.updatedAt ?? null, score, missing };
  });
}
