/**
 * Version history of published songs. The song itself is edited in place; every
 * state it has had is appended to `SongRevision`. Until that table exists
 * (migration not applied) edits work as before and no history is kept.
 */
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingRelation, isUniqueViolation } from '@/lib/postgrest';
import { parseMomentsFromPostgreSQL, parseTagsFromPostgreSQL } from '@/lib/utils';
import { stateHash, type SongState } from './song-state';

export class StudioError extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 503) {
    super(message);
  }
}

export interface StudioSong {
  id: string;
  slug: string | null;
  currentVersionId: string | null;
  creatorId: number | null;
  createdAt: string | null;
  state: SongState;
}

export type RevisionOrigin = 'original' | 'edit' | 'suggestion' | 'restore' | 'api' | 'external';

export interface Revision {
  id: string;
  songId: string;
  number: number;
  snapshot: SongState;
  editorId: number | null;
  approverId: number | null;
  note: string | null;
  origin: RevisionOrigin;
  suggestionId: string | null;
  createdAt: string;
}

export interface RevisionMeta {
  editorId: number | null;
  approverId?: number | null;
  note?: string | null;
  origin: RevisionOrigin;
  suggestionId?: string | null;
}

export async function loadSong(db: SupabaseClient, songId: string): Promise<StudioSong | null> {
  const { data: song, error } = await db
    .from('Song')
    .select('id, slug, title, author, type, mainInstrument, capo, moments, tags, currentVersionId, createdAt')
    .eq('id', songId)
    .maybeSingle();
  if (error) throw new Error(`Song lookup failed: ${error.message}`);
  if (!song) return null;

  let version: any = null;
  if (song.currentVersionId) {
    const result = await db
      .from('SongVersion')
      .select('id, sourceText, keyOriginal, mediaUrl, youtubeLink, spotifyLink, createdById, createdAt')
      .eq('id', song.currentVersionId)
      .maybeSingle();
    if (result.error) throw new Error(`Song version lookup failed: ${result.error.message}`);
    version = result.data;
  }

  return {
    id: song.id,
    slug: song.slug ?? null,
    currentVersionId: version ? song.currentVersionId : null,
    creatorId: version?.createdById ?? null,
    createdAt: version?.createdAt ?? song.createdAt ?? null,
    state: {
      title: song.title ?? '',
      author: song.author ?? '',
      type: song.type,
      instrument: song.mainInstrument ?? '',
      capo: song.capo || 0,
      moments: parseMomentsFromPostgreSQL(song.moments),
      tags: parseTagsFromPostgreSQL(song.tags),
      markdown: version?.sourceText ?? '',
      keyOriginal: version?.keyOriginal ?? '',
      mediaUrl: version?.mediaUrl ?? '',
      youtubeLink: version?.youtubeLink ?? '',
      spotifyLink: version?.spotifyLink ?? '',
    },
  };
}

/** Newest first. `available` is false while the migration is not applied. */
export async function listRevisions(db: SupabaseClient, songId: string, limit = 100) {
  const { data, error } = await db
    .from('SongRevision')
    .select('*')
    .eq('songId', songId)
    .order('number', { ascending: false })
    .limit(limit);
  if (isMissingRelation(error)) return { available: false, revisions: [] as Revision[] };
  if (error) throw new Error(`Revision lookup failed: ${error.message}`);
  const revisions = ((data ?? []) as Revision[]).map(revision => ({
    ...revision,
    snapshot: { ...revision.snapshot, tags: parseTagsFromPostgreSQL(revision.snapshot.tags) },
  }));
  return { available: true, revisions };
}

async function appendRevision(db: SupabaseClient, songId: string, snapshot: SongState, meta: RevisionMeta, createdAt?: string | null) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { revisions } = await listRevisions(db, songId, 1);
    const { error } = await db.from('SongRevision').insert({
      id: randomUUID(),
      songId,
      number: (revisions[0]?.number ?? 0) + 1,
      snapshot,
      editorId: meta.editorId,
      approverId: meta.approverId ?? null,
      note: meta.note ?? null,
      origin: meta.origin,
      suggestionId: meta.suggestionId ?? null,
      createdAt: createdAt ?? new Date().toISOString(),
    });
    if (!error) return;
    if (!isUniqueViolation(error)) throw new Error(`Revision insert failed: ${error.message}`);
  }
  throw new Error('Revision insert failed: could not reserve a number');
}

/**
 * Runs a change to a song with its history kept. The state about to be
 * overwritten is saved first; if that fails, nothing is changed.
 */
export async function withHistory(
  db: SupabaseClient,
  before: StudioSong,
  meta: RevisionMeta,
  apply: () => Promise<void>,
): Promise<StudioSong> {
  const { available, revisions } = await listRevisions(db, before.id, 1);
  if (available) {
    const latest = revisions[0];
    if (!latest) {
      await appendRevision(db, before.id, before.state, { editorId: before.creatorId, origin: 'original' }, before.createdAt);
    } else if (stateHash(latest.snapshot) !== stateHash(before.state)) {
      await appendRevision(db, before.id, before.state, { editorId: null, origin: 'external' });
    }
  }

  await apply();

  const after = await loadSong(db, before.id);
  if (!after) throw new StudioError('Música não encontrada', 404);
  if (available && stateHash(after.state) !== stateHash(before.state)) {
    try {
      await appendRevision(db, before.id, after.state, meta);
    } catch (error) {
      // The change is saved; the next edit records this state as an outside change.
      console.error('[STUDIO_HISTORY]', { songId: before.id, message: (error as Error).message });
    }
  }
  return after;
}
