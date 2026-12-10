/** What happened lately in the Studio, across every song and person. Server only. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingRelation } from '@/lib/postgrest';
import type { RevisionOrigin } from './history';
import { songSummaries, userProfiles } from './suggestions';

export const ACTIVITY_PAGE = 30;

export type ActivityKind = RevisionOrigin | 'suggested' | 'rejected';

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  at: string;
  song: { id: string; title: string; slug: string | null };
  person: { name: string; image: string | null } | null;
  /** Who accepted a suggestion or rejected one, when not the same person. */
  reviewer: string | null;
  /** The version created, for changes to the song. */
  version: number | null;
  note: string | null;
  /** The suggestion behind it, for reviewers. */
  suggestionId: string | null;
}

interface Row { id: string; kind: ActivityKind; at: string; songId: string; personId: number | null; reviewerId: number | null; version: number | null; note: string | null; suggestionId: string | null }

/**
 * Newest first, `ACTIVITY_PAGE` at a time before `before`. Published changes are
 * seen by everyone signed in, as each song's history is; suggestions only by
 * reviewers. `available` is false while the Studio migration is not applied.
 */
export async function listActivity(db: SupabaseClient, { before, reviewer }: { before?: string; reviewer: boolean }) {
  const older = <Q extends { lt: (column: string, value: string) => Q }>(query: Q, column: string) => (before ? query.lt(column, before) : query);

  const revisions = await older(
    db.from('SongRevision').select('id, songId, number, editorId, approverId, origin, note, suggestionId, createdAt'),
    'createdAt',
  ).order('createdAt', { ascending: false }).limit(ACTIVITY_PAGE);
  if (isMissingRelation(revisions.error)) return { available: false, items: [] as ActivityItem[], next: null };
  if (revisions.error) throw new Error(`Activity lookup failed: ${revisions.error.message}`);

  const rows: Row[] = (revisions.data ?? []).map((revision: any) => ({
    id: `revision:${revision.id}`, kind: revision.origin, at: revision.createdAt, songId: revision.songId,
    personId: revision.editorId, reviewerId: revision.approverId, version: revision.number,
    note: revision.note, suggestionId: revision.suggestionId,
  }));

  if (reviewer) {
    // An accepted suggestion is already a new version; only sending and refusing add to it.
    const [sent, refused] = await Promise.all([
      older(db.from('SongSuggestion').select('id, songId, authorId, note, createdAt'), 'createdAt')
        .order('createdAt', { ascending: false }).limit(ACTIVITY_PAGE),
      older(db.from('SongSuggestion').select('id, songId, authorId, reviewerId, reviewNote, reviewedAt').eq('status', 'REJECTED'), 'reviewedAt')
        .order('reviewedAt', { ascending: false }).limit(ACTIVITY_PAGE),
    ]);
    for (const result of [sent, refused]) {
      if (result.error && !isMissingRelation(result.error)) throw new Error(`Activity lookup failed: ${result.error.message}`);
    }
    for (const item of (sent.data ?? []) as any[]) {
      rows.push({ id: `suggested:${item.id}`, kind: 'suggested', at: item.createdAt, songId: item.songId, personId: item.authorId, reviewerId: null, version: null, note: item.note, suggestionId: item.id });
    }
    for (const item of (refused.data ?? []) as any[]) {
      if (!item.reviewedAt) continue;
      rows.push({ id: `rejected:${item.id}`, kind: 'rejected', at: item.reviewedAt, songId: item.songId, personId: item.reviewerId, reviewerId: null, version: null, note: item.reviewNote, suggestionId: item.id });
    }
  }

  const page = rows
    .toSorted((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, ACTIVITY_PAGE);
  const [songs, people] = await Promise.all([
    songSummaries(db, page.map(row => row.songId)),
    userProfiles(db, page.flatMap(row => [row.personId, row.reviewerId])),
  ]);

  const items: ActivityItem[] = page.flatMap(row => {
    const song = songs.get(row.songId);
    if (!song) return [];
    const person = row.personId === null ? null : people.get(row.personId) ?? null;
    const reviewerName = row.reviewerId !== null && row.reviewerId !== row.personId ? people.get(row.reviewerId)?.name ?? null : null;
    return [{
      id: row.id, kind: row.kind, at: row.at, song, person, reviewer: reviewerName, version: row.version, note: row.note,
      suggestionId: reviewer ? row.suggestionId : null,
    }];
  });
  // A full page may have more behind it; it continues from its oldest entry.
  return { available: true, items, next: page.length === ACTIVITY_PAGE ? page[page.length - 1].at : null };
}
