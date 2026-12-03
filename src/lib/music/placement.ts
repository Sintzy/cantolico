/**
 * Putting chords where a person points: the places in a song where a chord can
 * go, and the edits that put, change, move and remove one. Chords are written
 * either inside the lyric line (exact syllable) or on a row above it (back to
 * back). Positions are always the one chosen; nothing is aligned by guessing.
 */
import { parseChord } from './chords';
import { lineShape } from './song';

/** A chord as written in the source. Lines are 0-based; `start`/`end` cover the brackets. */
export interface ChordRef {
  line: number;
  start: number;
  end: number;
  name: string;
}

export interface Spot {
  /** Character in the source line where an inline chord would go. */
  offset: number;
  /** The syllable shown; empty for the place after the last word. */
  text: string;
  /** Shown as a note ([Bis]); chords cannot go inside it. */
  note?: boolean;
  /** Followed by a space. */
  space: boolean;
  chords: ChordRef[];
}

export type PlacementLine =
  | { kind: 'blank'; line: number }
  | { kind: 'section'; line: number; text: string }
  | { kind: 'row'; line: number; label: string; chords: ChordRef[] }
  | { kind: 'lyric'; line: number; above: ChordRef[]; spots: Spot[] };

const BRACKET = /\[([^[\]]*)\]/g;
const MARKERS = /\*\*|__|~~|\*|_/g;

export function chordsOnLine(text: string, line: number): ChordRef[] {
  return Array.from(text.matchAll(BRACKET))
    .filter(match => parseChord(match[1]))
    .map(match => ({ line, start: match.index, end: match.index + match[0].length, name: match[1].trim() }));
}

const VOWEL = /[aeiouáàâãéêíóôõúü]/i;
/** A consonant (or Portuguese pair) followed by a vowel starts a syllable. */
const ONSET = /^(?:ch|lh|nh|qu|gu|[pbtdcgfkv][rl]|[b-df-hj-np-tv-zç])[aeiouáàâãéêíóôõúü]/i;
const PAIR = /^(?:ch|lh|nh|qu|gu|[pbtdcgfkv][rl])$/i;

/** Approximate Portuguese syllables, good enough to offer places for chords. */
export function syllables(word: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (let i = 1; i < word.length; i++) {
    if (!ONSET.test(word.slice(i)) || PAIR.test(word.slice(i - 1, i + 1)) || !VOWEL.test(word.slice(from, i))) continue;
    parts.push(word.slice(from, i));
    from = i;
  }
  parts.push(word.slice(from));
  return parts;
}

const PIECE = /(\[[^[\]]*\])|(#mic#|\*\*|__|~~|\*|_)|(\s+)|((?:(?!#mic#|\*\*|__|~~)[^[\]*_\s])+|[[\]])/gi;

function spotsOf(text: string, line: number): Spot[] {
  const spots: Spot[] = [];
  let waiting: ChordRef[] = [];
  const add = (offset: number, shown: string, note = false) => {
    spots.push({ offset: waiting[0]?.start ?? offset, text: shown, space: false, chords: waiting, ...(note ? { note } : {}) });
    waiting = [];
  };
  let end = 0;
  for (const match of text.matchAll(PIECE)) {
    const [whole, bracket, marker, space, word] = match;
    const offset = match.index;
    if (bracket) {
      const inner = bracket.slice(1, -1);
      if (parseChord(inner)) waiting.push({ line, start: offset, end: offset + whole.length, name: inner.trim() });
      else add(offset, bracket, true);
      end = offset + whole.length;
    } else if (word) {
      let at = offset;
      for (const syllable of syllables(word)) {
        add(at, syllable);
        at += syllable.length;
      }
      end = at;
    } else if (space) {
      if (spots.length) spots[spots.length - 1].space = true;
    } else if (!marker) {
      end = offset + whole.length;
    }
  }
  // The place after the last word, inside any closing formatting marker.
  add(Math.max(end, 0), '');
  return spots;
}

const split = (source: string) => source.replace(/\r\n?/g, '\n').split('\n');
const isGroupedRow = (text: string | undefined) => {
  const shape = lineShape(text ?? '');
  // "Intro: [C]" reads as a passage, so it never belongs to a lyric.
  return shape.kind === 'row' && shape.spacing === 'grouped' && /^[\s*_~(]*\[/.test(text!);
};

export function placementLines(source: string): PlacementLine[] {
  const rows = split(source);
  const result: PlacementLine[] = [];
  rows.forEach((text, line) => {
    const shape = lineShape(text);
    if (shape.kind === 'blank') result.push({ kind: 'blank', line });
    else if (shape.kind === 'section') result.push({ kind: 'section', line, text: text.replace(MARKERS, '').trim() });
    else if (shape.kind === 'row') {
      // Shown with its lyric line instead.
      if (isGroupedRow(text) && lineShape(rows[line + 1] ?? '').kind === 'lyric') return;
      result.push({ kind: 'row', line, label: text.replace(BRACKET, '').replace(MARKERS, '').trim(), chords: chordsOnLine(text, line) });
    } else {
      result.push({ kind: 'lyric', line, above: isGroupedRow(rows[line - 1]) ? chordsOnLine(rows[line - 1], line - 1) : [], spots: spotsOf(text, line) });
    }
  });
  return result;
}

const bracketed = (chord: string) => (parseChord(chord) ? `[${chord.trim()}]` : null);

function editLine(source: string, line: number, edit: (text: string) => string | null): string {
  const rows = split(source);
  if (rows[line] === undefined) return source;
  const next = edit(rows[line]);
  if (next === null) rows.splice(line, 1);
  else rows[line] = next;
  return rows.join('\n');
}

export function insertChord(source: string, line: number, offset: number, chord: string): string {
  const token = bracketed(chord);
  return token ? editLine(source, line, text => text.slice(0, offset) + token + text.slice(offset)) : source;
}

export function replaceChord(source: string, ref: ChordRef, chord: string): string {
  const token = bracketed(chord);
  return token ? editLine(source, ref.line, text => text.slice(0, ref.start) + token + text.slice(ref.end)) : source;
}

/** Removes a chord. A chord row left with nothing on it goes too. */
export function removeChord(source: string, ref: ChordRef): string {
  return editLine(source, ref.line, text => {
    const row = lineShape(text).kind === 'row';
    const next = text.slice(0, ref.start) + text.slice(ref.end);
    if (!row) return next;
    if (!next.replace(MARKERS, '').trim()) return null;
    return next.replace(/(\S) {2,}/g, '$1 ').trim();
  });
}

/** Adds a chord to the row above a lyric line, creating the row if there is none. */
export function addChordAbove(source: string, line: number, chord: string): string {
  const token = bracketed(chord);
  if (!token) return source;
  const rows = split(source);
  if (rows[line] === undefined) return source;
  if (isGroupedRow(rows[line - 1])) {
    const end = rows[line - 1].lastIndexOf(']') + 1;
    rows[line - 1] = rows[line - 1].slice(0, end) + token + rows[line - 1].slice(end);
  } else {
    rows.splice(line, 0, token);
  }
  return rows.join('\n');
}

export type Destination = { line: number; offset: number } | { line: number; above: true };

/** Takes a chord from where it is and puts it at the destination. */
export function moveChord(source: string, ref: ChordRef, to: Destination): string {
  const without = removeChord(source, ref);
  const removedRow = split(without).length < split(source).length;
  const line = removedRow && ref.line < to.line ? to.line - 1 : to.line;
  if ('above' in to) return addChordAbove(without, line, ref.name);
  const length = ref.end - ref.start;
  const offset = to.line === ref.line && to.offset > ref.start ? Math.max(ref.start, to.offset - length) : to.offset;
  return insertChord(without, line, offset, ref.name);
}

/** Swaps a chord with its neighbour on the same line: -1 earlier, 1 later. */
export function swapChord(source: string, ref: ChordRef, direction: -1 | 1): string {
  return editLine(source, ref.line, text => {
    const chords = chordsOnLine(text, ref.line);
    const index = chords.findIndex(chord => chord.start === ref.start);
    const other = chords[index + direction];
    if (index < 0 || !other) return text;
    const [a, b] = direction < 0 ? [other, ref] : [ref, other];
    return text.slice(0, a.start) + text.slice(b.start, b.end) + text.slice(a.end, b.start) + text.slice(a.start, a.end) + text.slice(b.end);
  });
}
