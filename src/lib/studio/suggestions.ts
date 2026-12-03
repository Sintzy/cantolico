/** Changes proposed by people who cannot edit a song directly. */
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingRelation, isSafeId } from '@/lib/postgrest';
import { parseOptionalText } from '@/lib/song-payload';
import { loadSong, StudioError } from './history';
import { parseChanges } from './parse-state';
import { saveSong } from './save-song';
import { mergeSuggestion, type SongState } from './song-state';

export type SuggestionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
export const SUGGESTION_STATUSES: readonly SuggestionStatus[] = ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'];

export interface Suggestion {
  id: string;
  songId: string;
  authorId: number | null;
  base: SongState;
  proposed: SongState;
  note: string | null;
  status: SuggestionStatus;
  reviewerId: number | null;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

const NOT_AVAILABLE = 'As sugestões ainda não estão disponíveis.';
const MAX_NOTE = 1000;
/** Fields that only staff may change. */
const STAFF_ONLY = ['type', 'mediaUrl'] as const;

function check(error: { code?: string; message: string } | null, step: string) {
  if (!error) return;
  if (isMissingRelation(error)) throw new StudioError(NOT_AVAILABLE, 503);
  throw new Error(`${step} failed: ${error.message}`);
}

export async function createSuggestion(db: SupabaseClient, args: { songId: unknown; authorId: number; input: unknown; note: unknown }) {
  if (!isSafeId(args.songId)) throw new StudioError('Música não encontrada', 404);
  const song = await loadSong(db, args.songId);
  if (!song) throw new StudioError('Música não encontrada', 404);

  const changes = parseChanges(args.input, song.state);
  for (const field of STAFF_ONLY) delete changes[field];
  if (!Object.keys(changes).length) throw new StudioError('Não há alterações para sugerir', 400);

  const pending = await db.from('SongSuggestion').select('id')
    .eq('songId', song.id).eq('authorId', args.authorId).eq('status', 'PENDING').limit(1);
  check(pending.error, 'Suggestion lookup');
  if (pending.data?.length) throw new StudioError('Já tens uma sugestão pendente para este cântico. Retira-a para enviar outra.', 409);

  const id = randomUUID();
  const { error } = await db.from('SongSuggestion').insert({
    id,
    songId: song.id,
    authorId: args.authorId,
    base: song.state,
    proposed: { ...song.state, ...changes },
    note: parseOptionalText(args.note, 'Nota', MAX_NOTE),
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  });
  check(error, 'Suggestion insert');
  return { id };
}

export async function listSuggestions(
  db: SupabaseClient,
  filter: { status?: SuggestionStatus; authorId?: number; songId?: string; limit?: number },
) {
  let query = db.from('SongSuggestion')
    .select('id, songId, authorId, note, status, reviewNote, createdAt, reviewedAt')
    .order('createdAt', { ascending: false })
    .limit(filter.limit ?? 100);
  if (filter.status) query = query.eq('status', filter.status);
  if (filter.authorId !== undefined) query = query.eq('authorId', filter.authorId);
  if (filter.songId) query = query.eq('songId', filter.songId);
  const { data, error } = await query;
  if (isMissingRelation(error)) return { available: false as const, suggestions: [] };
  check(error, 'Suggestion list');
  const rows = (data ?? []) as Array<Omit<Suggestion, 'base' | 'proposed' | 'reviewerId'>>;
  const [songs, names] = await Promise.all([
    songSummaries(db, rows.map(row => row.songId)),
    userNames(db, rows.map(row => row.authorId)),
  ]);
  return {
    available: true as const,
    suggestions: rows.map(row => ({ ...row, song: songs.get(row.songId) ?? null, authorName: names.get(row.authorId!) ?? null })),
  };
}

export async function songSummaries(db: SupabaseClient, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map<string, { id: string; title: string; slug: string | null }>();
  const { data, error } = await db.from('Song').select('id, title, slug').in('id', unique);
  check(error, 'Song titles');
  return new Map((data ?? []).map((song: any) => [song.id as string, { id: song.id, title: song.title, slug: song.slug }]));
}

/** Display names only: addresses never leave the server. */
/** Names and pictures, for showing who did what. Nothing else about the person is read. */
export async function userProfiles(db: SupabaseClient, ids: Array<number | null>) {
  const unique = [...new Set(ids.filter((id): id is number => id !== null && id !== undefined))];
  if (!unique.length) return new Map<number, { name: string; image: string | null }>();
  const { data, error } = await db.from('User').select('id, name, image').in('id', unique);
  check(error, 'User profiles');
  return new Map((data ?? []).map((user: any) => [user.id as number, { name: (user.name as string) || 'Utilizador', image: (user.image as string) ?? null }]));
}

export async function userNames(db: SupabaseClient, ids: Array<number | null>) {
  const unique = [...new Set(ids.filter((id): id is number => id !== null && id !== undefined))];
  if (!unique.length) return new Map<number, string>();
  const { data, error } = await db.from('User').select('id, name').in('id', unique);
  check(error, 'User names');
  return new Map((data ?? []).map((user: any) => [user.id as number, (user.name as string) || 'Utilizador']));
}

async function findSuggestion(db: SupabaseClient, id: string): Promise<Suggestion> {
  if (!isSafeId(id)) throw new StudioError('Sugestão não encontrada', 404);
  const { data, error } = await db.from('SongSuggestion').select('*').eq('id', id).maybeSingle();
  check(error, 'Suggestion lookup');
  if (!data) throw new StudioError('Sugestão não encontrada', 404);
  return data as Suggestion;
}

/** Visible to its author and to reviewers; anyone else is told it does not exist. */
export async function getSuggestion(db: SupabaseClient, id: string, viewer: { id: number; isReviewer: boolean }) {
  const suggestion = await findSuggestion(db, id);
  if (!viewer.isReviewer && suggestion.authorId !== viewer.id) throw new StudioError('Sugestão não encontrada', 404);
  const song = await loadSong(db, suggestion.songId);
  if (!song) throw new StudioError('Música não encontrada', 404);
  const names = await userNames(db, [suggestion.authorId, suggestion.reviewerId]);
  return {
    suggestion,
    song,
    merge: mergeSuggestion(suggestion.base, suggestion.proposed, song.state),
    authorName: names.get(suggestion.authorId!) ?? null,
    reviewerName: names.get(suggestion.reviewerId!) ?? null,
  };
}

/** Moves a suggestion out of PENDING, only if it is still there. */
async function claim(db: SupabaseClient, id: string, patch: Record<string, unknown>) {
  const { data, error } = await db.from('SongSuggestion')
    .update({ ...patch, reviewedAt: new Date().toISOString() })
    .eq('id', id).eq('status', 'PENDING').select('id');
  check(error, 'Suggestion update');
  if (!data?.length) throw new StudioError('Esta sugestão já foi tratada', 409);
}

export async function withdrawSuggestion(db: SupabaseClient, id: string, userId: number) {
  const suggestion = await findSuggestion(db, id);
  if (suggestion.authorId !== userId) throw new StudioError('Só quem fez a sugestão a pode retirar', 403);
  await claim(db, id, { status: 'WITHDRAWN' });
}

export async function rejectSuggestion(db: SupabaseClient, id: string, reviewerId: number, reviewNote: unknown) {
  await findSuggestion(db, id);
  const note = parseOptionalText(reviewNote, 'Motivo', MAX_NOTE);
  if (!note) throw new StudioError('Indica o motivo da rejeição', 400);
  await claim(db, id, { status: 'REJECTED', reviewerId, reviewNote: note });
}

/**
 * Publishes a suggestion. Without `input` it is merged as proposed, which is
 * refused on conflicts; with `input` the reviewer's corrected version is saved.
 */
export async function acceptSuggestion(
  db: SupabaseClient,
  args: { id: string; reviewerId: number; input?: unknown; expectedHash?: unknown; reviewNote?: unknown },
) {
  const suggestion = await findSuggestion(db, args.id);
  const song = await loadSong(db, suggestion.songId);
  if (!song) throw new StudioError('Música não encontrada', 404);
  const corrected = args.input !== undefined && args.input !== null;
  if (typeof args.expectedHash !== 'string') throw new StudioError('Falta a versão que foi revista', 400);

  const merge = mergeSuggestion(suggestion.base, suggestion.proposed, song.state);
  if (!corrected && merge.conflicts.length) {
    throw new StudioError('A música mudou nos mesmos campos. Corrige a sugestão antes de aceitar.', 409);
  }
  const reviewNote = parseOptionalText(args.reviewNote, 'Nota', MAX_NOTE);
  await claim(db, args.id, { status: 'ACCEPTED', reviewerId: args.reviewerId, reviewNote });

  try {
    return await saveSong(db, {
      songId: song.id,
      input: corrected ? args.input : merge.merged,
      expectedHash: args.expectedHash,
      meta: {
        editorId: suggestion.authorId,
        approverId: args.reviewerId,
        origin: 'suggestion',
        note: suggestion.note,
        suggestionId: suggestion.id,
      },
    });
  } catch (error) {
    const { error: revertError } = await db.from('SongSuggestion')
      .update({ status: 'PENDING', reviewerId: null, reviewNote: null, reviewedAt: null })
      .eq('id', args.id);
    if (revertError) console.error('[STUDIO_SUGGESTION] could not reopen', { id: args.id, message: revertError.message });
    throw error;
  }
}
