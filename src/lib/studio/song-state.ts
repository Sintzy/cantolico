/**
 * Everything about a song that the Studio edits, versions and compares.
 * Pure: shared by the server and the browser.
 */
import type { SongFormValue } from '@/components/music/song-form';

export interface SongState extends SongFormValue {
  keyOriginal: string;
  mediaUrl: string;
}

export type SongField = keyof SongState;

export const FIELD_LABELS: Record<SongField, string> = {
  title: 'Título',
  author: 'Autor',
  type: 'Tipo',
  instrument: 'Instrumento',
  capo: 'Capo',
  moments: 'Momentos litúrgicos',
  tags: 'Tags',
  markdown: 'Letra e acordes',
  keyOriginal: 'Tom original',
  mediaUrl: 'URL de áudio (sistema antigo)',
  youtubeLink: 'YouTube',
  spotifyLink: 'Spotify',
};

export const SONG_FIELDS: readonly SongField[] = [
  'title', 'author', 'type', 'instrument', 'capo', 'moments', 'tags',
  'markdown', 'keyOriginal', 'mediaUrl', 'youtubeLink', 'spotifyLink',
];

/** The order of moments and tags carries no meaning. */
const canonical = (value: unknown) => (Array.isArray(value) ? JSON.stringify([...value].sort()) : JSON.stringify(value));

export const sameValue = (a: unknown, b: unknown) => canonical(a) === canonical(b);

export function changedFields(before: SongState, after: SongState): SongField[] {
  return SONG_FIELDS.filter(field => !sameValue(before[field], after[field]));
}

/** Identifies a state, so a save can detect that someone else changed the song first. */
export function stateHash(state: SongState): string {
  const text = SONG_FIELDS.map(field => canonical(state[field])).join('\u0000');
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
  }
  return `${hash.toString(16)}-${text.length}`;
}

export interface Merge {
  merged: SongState;
  /** Fields the suggestion changes. */
  changes: SongField[];
  /** Of those, the ones that were also changed differently since the suggestion was written. */
  conflicts: SongField[];
}

/** Applies what a suggestion changed (`base` → `proposed`) on top of the song as it is now. */
export function mergeSuggestion(base: SongState, proposed: SongState, current: SongState): Merge {
  const changes = changedFields(base, proposed);
  const conflicts = changes.filter(field => !sameValue(current[field], base[field]) && !sameValue(current[field], proposed[field]));
  const merged = { ...current };
  for (const field of changes) Object.assign(merged, { [field]: proposed[field] });
  return { merged, changes, conflicts };
}
