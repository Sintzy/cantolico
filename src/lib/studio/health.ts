/**
 * What a published song still lacks. Pure: the Studio library, the editor and
 * the home screen all use these same checks.
 */
import { extractChords, parseSong } from '@/lib/music';
import type { SongState } from './song-state';

export type CheckId = 'format' | 'chords' | 'moments' | 'key' | 'listen' | 'author' | 'tags';

/** Where in the editor a check is fixed. */
export type CheckArea = 'lyrics' | 'details' | 'links';

export interface Check {
  id: CheckId;
  label: string;
  done: boolean;
  /** Why it is not done, in a few words. */
  hint?: string;
  area: CheckArea;
}

export interface Health {
  checks: Check[];
  missing: CheckId[];
  /** Share of checks that pass, 0 to 100. */
  score: number;
}

export const CHECK_LABELS: Record<CheckId, string> = {
  format: 'Acordes bem escritos',
  chords: 'Tem acordes',
  moments: 'Momento litúrgico',
  key: 'Tom original',
  listen: 'Gravação para ouvir',
  author: 'Autor',
  tags: 'Tags',
};

/** `hasAudio`: an audio file is attached to the current version. */
export function songHealth(song: SongState, { hasAudio = false }: { hasAudio?: boolean } = {}): Health {
  const chords = song.type === 'ACORDES';
  const check = (id: CheckId, done: boolean, area: CheckArea, hint?: string): Check =>
    ({ id, label: CHECK_LABELS[id], done, area, ...(done || !hint ? {} : { hint }) });

  const checks: Check[] = [];
  if (chords) {
    const warnings = song.markdown.trim() ? parseSong(song.markdown).warnings.length : 0;
    checks.push(
      check('format', warnings === 0, 'lyrics', `${warnings} ${warnings === 1 ? 'ponto' : 'pontos'} a rever`),
      check('chords', extractChords(song.markdown).length > 0, 'lyrics', 'A letra ainda não tem acordes'),
    );
  }
  checks.push(check('moments', song.moments.length > 0, 'details', 'Em que momento da Missa se canta?'));
  if (chords) checks.push(check('key', Boolean(song.keyOriginal.trim()), 'details', 'Em que tom foi escrito?'));
  checks.push(
    check('listen', hasAudio || Boolean(song.youtubeLink.trim() || song.spotifyLink.trim() || song.mediaUrl.trim()), 'links', 'Junta um YouTube, Spotify ou áudio'),
    check('author', Boolean(song.author.trim()), 'details', 'Quem o compôs?'),
    check('tags', song.tags.length > 0, 'details', 'Palavras que ajudam a encontrá-lo'),
  );

  const missing = checks.filter(item => !item.done).map(item => item.id);
  return { checks, missing, score: Math.round(((checks.length - missing.length) / checks.length) * 100) };
}

/** What a filter in the library shows: songs that fail this check. */
export const NEED_LABELS: Record<CheckId, string> = {
  format: 'Acordes a corrigir',
  chords: 'Sem acordes',
  moments: 'Sem momento',
  key: 'Sem tom',
  listen: 'Sem gravação',
  author: 'Sem autor',
  tags: 'Sem tags',
};

/** The checks that matter most to people singing from the song, first. */
export const NEED_ORDER: CheckId[] = ['format', 'chords', 'moments', 'listen', 'key', 'author', 'tags'];
