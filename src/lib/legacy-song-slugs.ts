/**
 * Addresses published before the slug generator kept accented letters
 * ("Corça" was /musics/cora), pointing at the song id. A song that uses the
 * address today always wins: this is only read when no slug or id matches.
 */
import LEGACY from './legacy-song-slugs.json';

export const legacySongId = (slug: string): string | null =>
  Object.hasOwn(LEGACY, slug) ? (LEGACY as Record<string, string>)[slug] : null;
