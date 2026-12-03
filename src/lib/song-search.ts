/**
 * Ranking of the song catalogue by title, author, tags and lyrics. Accents,
 * punctuation and case never matter, and the last word may be unfinished.
 */
import Fuse from 'fuse.js';

export interface IndexedSong {
  id: string;
  title: string;
  slug: string;
  author: string | null;
  tags: string[];
  moments: string[];
  createdAt: string | null;
  /** Without chords, one line per line. */
  lyrics: string;
}

/** The part of a lyric line that matched, to show under the title. */
export interface Snippet {
  before: string;
  match: string;
  after: string;
}

export type SongHit = Omit<IndexedSong, 'lyrics'> & { snippet: Snippet | null };

const MAX_WORDS = 12;
const MOMENT_BOOST = 50;

/** Lower case words separated by single spaces, with a leading space so `includes(' ' + x)` means "a word starting with x". */
const fold = (text: string) =>
  ` ${text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;

/** Where `needle` (already folded, with its leading space) sits in the original line. */
function locate(line: string, needle: string): [number, number] | null {
  let folded = ' ';
  const origin = [0];
  let index = 0;
  for (const character of line) {
    const plain = character.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (/^[\p{L}\p{N}]+$/u.test(plain)) {
      for (const unit of plain.split('')) {
        folded += unit;
        origin.push(index);
      }
    } else if (plain && !folded.endsWith(' ')) {
      folded += ' ';
      origin.push(index);
    }
    index += character.length;
  }
  const at = folded.indexOf(needle);
  if (at < 0) return null;
  const start = origin[at + 1];
  const last = origin[at + needle.length - 1];
  return [start, last + String.fromCodePoint(line.codePointAt(last)!).length];
}

function cut(line: string, [start, end]: [number, number]): Snippet {
  const before = line.slice(0, start);
  const after = line.slice(end);
  return {
    before: before.length > 32 ? `…${before.slice(-30)}` : before,
    match: line.slice(start, end),
    after: after.length > 70 ? `${after.slice(0, 68)}…` : after,
  };
}

/** The lyric line where the phrase starts, or else the line with most of the words. */
function snippetFor(lyrics: string, phrase: string, words: string[]): Snippet | null {
  const lines = lyrics.normalize('NFC').split('\n').filter(line => line.trim());
  const folded = lines.map(fold);
  const whole = folded.join('');
  const at = whole.indexOf(phrase);
  if (at >= 0) {
    let offset = 0;
    for (let index = 0; index < lines.length; index++) {
      if (at < offset + folded[index].length) {
        // The phrase may run on into the next line.
        const inLine = folded[index].slice(at - offset);
        const range = locate(lines[index], inLine.length < phrase.length ? inLine : phrase);
        return range && cut(lines[index], range);
      }
      offset += folded[index].length;
    }
  }
  const counts = folded.map(line => words.filter(word => line.includes(` ${word}`)).length);
  const best = counts.indexOf(Math.max(0, ...counts));
  if (best < 0 || !counts[best]) return null;
  const word = words.find(candidate => folded[best].includes(` ${candidate}`))!;
  const range = locate(lines[best], ` ${word}`);
  return range && cut(lines[best], range);
}

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });

const hit = ({ lyrics: _lyrics, ...song }: IndexedSong, snippet: Snippet | null = null): SongHit => ({ ...song, snippet });

/**
 * Best matches first. `moment` lifts songs of that moment within the same kind of match.
 * Without a query: the songs of `moment` (or all), newest first.
 */
export function searchSongs(songs: IndexedSong[], query: string, { moment }: { moment?: string | null } = {}): SongHit[] {
  const phrase = fold(query);
  const words = phrase.split(' ').filter(Boolean).slice(0, MAX_WORDS);

  if (!words.length) {
    return songs
      .filter(song => !moment || song.moments.includes(moment))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || byTitle(a, b))
      .map(song => hit(song));
  }

  const all = (text: string) => words.every(word => text.includes(` ${word}`));
  const found: Array<{ song: IndexedSong; score: number; inLyrics: boolean }> = [];
  const rest: IndexedSong[] = [];

  for (const song of songs) {
    const title = fold(song.title);
    let score = 0;
    let inLyrics = false;
    if (title === phrase) score = 1000;
    else if (title.startsWith(phrase)) score = 900;
    else if (title.includes(phrase)) score = 800;
    else if (all(title)) score = 700;
    else {
      const lyrics = fold(song.lyrics);
      const about = `${title}${fold(song.author ?? '')}${fold(song.tags.join(' '))}`;
      inLyrics = true;
      if (lyrics.includes(phrase)) score = 600;
      else if (all(about)) { score = 500; inLyrics = false; }
      else if (all(`${about}${lyrics}`)) score = 300;
    }
    if (!score) rest.push(song);
    else found.push({ song, score: score + (moment && song.moments.includes(moment) ? MOMENT_BOOST : 0), inLyrics });
  }

  found.sort((a, b) => b.score - a.score || byTitle(a.song, b.song));
  const results = found.map(({ song, inLyrics }) => hit(song, inLyrics ? snippetFor(song.lyrics, phrase, words) : null));

  // Titles with typos come last.
  const term = words.join(' ');
  if (term.length >= 4 && rest.length) {
    const fuzzy = new Fuse(rest, { keys: ['title'], threshold: 0.3, ignoreLocation: true, ignoreDiacritics: true });
    results.push(...fuzzy.search(term).map(match => hit(match.item)));
  }
  return results;
}
