/**
 * Who helped write a song: whoever first published it and everyone whose edit
 * or suggestion became a version. Only names and pictures leave the server.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingRelation } from '@/lib/postgrest';

export interface Contributor {
  id: number;
  name: string;
  image: string | null;
  /** Versions this person wrote. */
  contributions: number;
  creator: boolean;
}

export async function getContributors(db: SupabaseClient, songId: string, creatorId: number | null): Promise<Contributor[]> {
  const counts = new Map<number, number>();
  const credit = (id: number | null | undefined, amount = 1) => {
    if (typeof id === 'number') counts.set(id, (counts.get(id) ?? 0) + amount);
  };
  credit(creatorId);

  const { data: revisions, error } = await db.from('SongRevision').select('editorId, origin').eq('songId', songId);
  if (error && !isMissingRelation(error)) throw new Error(`Contributor lookup failed: ${error.message}`);
  // The first snapshot records the song as it already was, not new work.
  for (const revision of revisions ?? []) if (revision.origin !== 'original' && revision.origin !== 'external') credit(revision.editorId);

  if (counts.size === 0) return [];
  const { data: people, error: peopleError } = await db.from('User').select('id, name, image').in('id', [...counts.keys()]);
  if (peopleError) throw new Error(`Contributor lookup failed: ${peopleError.message}`);

  return (people ?? [])
    .filter(person => person.name?.trim())
    .map(person => ({ id: person.id, name: person.name.trim(), image: person.image ?? null, contributions: counts.get(person.id) ?? 0, creator: person.id === creatorId }))
    // The person who published it first, then the most active.
    .sort((a, b) => Number(b.creator) - Number(a.creator) || b.contributions - a.contributions || a.name.localeCompare(b.name, 'pt'));
}

export interface Community {
  /** Who has been helping lately, most active first. */
  people: Array<{ id: number; name: string; image: string | null; contributions: number }>;
  /** The viewer's own published improvements, among the same recent changes. */
  mine: { contributions: number; songs: number };
}

const RECENT = 500;

/** Recent work across the songbook, to thank the people doing it. Null before history exists. */
export async function getCommunity(db: SupabaseClient, viewerId: number, limit = 8): Promise<Community | null> {
  const { data, error } = await db.from('SongRevision')
    .select('songId, editorId, origin, createdAt')
    .order('createdAt', { ascending: false })
    .limit(RECENT);
  if (isMissingRelation(error)) return null;
  if (error) throw new Error(`Community lookup failed: ${error.message}`);

  const counts = new Map<number, number>();
  const mine = new Set<string>();
  for (const revision of data ?? []) {
    if (revision.origin === 'original' || revision.origin === 'external' || typeof revision.editorId !== 'number') continue;
    counts.set(revision.editorId, (counts.get(revision.editorId) ?? 0) + 1);
    if (revision.editorId === viewerId) mine.add(revision.songId);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit);
  let people: Community['people'] = [];
  if (top.length) {
    const found = await db.from('User').select('id, name, image').in('id', top.map(([id]) => id));
    if (found.error) throw new Error(`Community lookup failed: ${found.error.message}`);
    const byId = new Map((found.data ?? []).map(person => [person.id, person]));
    people = top.flatMap(([id, contributions]) => {
      const person = byId.get(id);
      return person?.name?.trim() ? [{ id, name: person.name.trim(), image: person.image ?? null, contributions }] : [];
    });
  }
  return { people, mine: { contributions: counts.get(viewerId) ?? 0, songs: mine.size } };
}
