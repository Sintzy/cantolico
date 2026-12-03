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
