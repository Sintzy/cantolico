/**
 * The song model and parser. Format is decided per line and per token:
 *
 *   [G][D][Em][C]      consecutive chords: belong to the lyric line below
 *   [G]O Senhor [D]é   inline chords: exact position in the lyric
 *   [C] [G] [E]        space-separated chords on their own line: independent passage
 *
 * Only bracketed text can be a chord. Nothing is aligned by counting spaces.
 */
import {
  accidentalOf,
  formatChord,
  keyOfChord,
  parseChord,
  preferenceForKey,
  type AccidentalPreference,
  type Chord,
} from './chords';
import { estimateKey } from './key';

export interface TextSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** A bracketed note that is not a chord, e.g. [Bis]. Brackets are kept in `text`. */
  annotation?: boolean;
}

/** An element of a chord row: a chord, or literal text such as "(", "x2" or "|". */
export type ChordItem =
  | { kind: 'chord'; chord: Chord }
  | { kind: 'text'; text: string };

export interface LyricSegment {
  chord?: Chord;
  /** Parentheses written around the chord. */
  open?: string;
  close?: string;
  spans: TextSpan[];
}

export type SongLine =
  | { kind: 'blank' }
  | { kind: 'section'; label: string }
  | { kind: 'passage'; label?: string; items: ChordItem[] }
  | { kind: 'lyric'; group?: ChordItem[]; segments: LyricSegment[] };

export type WarningCode =
  | 'legacy-marker'
  | 'unclosed-bracket'
  | 'unknown-chord'
  | 'unbracketed-chords'
  | 'spaced-chords-above-lyric'
  | 'grouped-chords-without-lyric'
  | 'grouped-chords-after-instrumental-label'
  | 'mixed-chord-spacing';

export interface SongWarning {
  code: WarningCode;
  /** 1-based line number in the source. */
  line: number;
  message: string;
}

export interface SongDocument {
  lines: SongLine[];
  warnings: SongWarning[];
}

const LEGACY_MARKER = /#mic#[ \t]*/gi;
const INSTRUMENTAL = 'Intro|Introdução|Ponte|Solo|Bridge|Instrumental|Interlude|Interlúdio';
const SECTION = new RegExp(
  `^(?:(?:${INSTRUMENTAL})(?:\\s*\\d+)?\\s*:?|(?:Refrão|Estrofe|Verso|Chorus|Verse|Pre-Chorus|Pré-Refrão|Coda|Outro|Final)(?:\\s*\\d+)?\\s*:)$`,
  'i',
);
const SECTION_PREFIX = new RegExp(
  `^((?:${INSTRUMENTAL}|Refrão|Estrofe|Verso|Chorus|Verse|Pre-Chorus|Pré-Refrão|Coda|Outro|Final)(?:\\s*\\d+)?\\s*:)\\s*(?=[\\[(])`,
  'i',
);
const INSTRUMENTAL_LABEL = new RegExp(`^(?:${INSTRUMENTAL})`, 'i');
/** Text allowed on a chord row besides chords: repetition marks, bars and parentheses. */
const ROW_TEXT = /^(?:\s|\(|\)|\||-|–|\/|%|\.|,|:|\d+\s*[x×]|[x×]\s*\d+|bis)*$/i;

/** Normalises line endings and removes the obsolete #mic# marker. Content is otherwise untouched. */
export function normalizeSongSource(source: string): string {
  return source
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter(line => !/^\s*#mic#\s*$/i.test(line))
    .join('\n')
    .replace(LEGACY_MARKER, '');
}

type Token =
  | { kind: 'bracket'; inner: string; chord: Chord | null }
  | { kind: 'text'; text: string };

function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  const bracket = /\[([^[\]]*)\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = bracket.exec(line)) !== null) {
    if (match.index > last) tokens.push({ kind: 'text', text: line.slice(last, match.index) });
    tokens.push({ kind: 'bracket', inner: match[1], chord: parseChord(match[1]) });
    last = bracket.lastIndex;
  }
  if (last < line.length) tokens.push({ kind: 'text', text: line.slice(last) });
  return tokens;
}

const BOLD_MARKERS = /\*\*|__|~~|\*|_/g;
const stripMarkers = (text: string) => text.replace(BOLD_MARKERS, '');

/** A chord row has at least one chord and nothing that reads as lyrics. */
function isChordRow(tokens: Token[]): boolean {
  let chords = 0;
  for (const token of tokens) {
    if (token.kind === 'bracket') {
      if (token.chord) chords += 1;
    } else if (!ROW_TEXT.test(stripMarkers(token.text))) {
      return false;
    }
  }
  return chords > 0;
}

function toChordItems(tokens: Token[]): ChordItem[] {
  const items: ChordItem[] = [];
  for (const token of tokens) {
    if (token.kind === 'bracket') {
      items.push(token.chord ? { kind: 'chord', chord: token.chord } : { kind: 'text', text: `[${token.inner}]` });
    } else {
      const text = stripMarkers(token.text).trim();
      if (text) items.push({ kind: 'text', text });
    }
  }
  return items;
}

/** "grouped": chords written back to back. "spaced": separated. "mixed": both. */
function rowSpacing(line: string): 'grouped' | 'spaced' | 'mixed' {
  const gaps = line.trim().match(/\](\s*)(?=\(?\s*\[)/g) ?? [];
  const spaced = gaps.filter(gap => /\s/.test(gap)).length;
  if (spaced === 0) return /\s/.test(line.trim()) ? 'spaced' : 'grouped';
  return spaced === gaps.length ? 'spaced' : 'mixed';
}

/** How the parser reads one source line on its own. Used by editing tools. */
export type LineShape =
  | { kind: 'blank' | 'section' | 'lyric' }
  /** A chord row; only a bare `grouped` row can belong to the lyric below. */
  | { kind: 'row'; spacing: 'grouped' | 'spaced' | 'mixed' };

export function lineShape(raw: string): LineShape {
  const trimmed = raw.replace(LEGACY_MARKER, '').trim();
  if (!trimmed) return { kind: 'blank' };
  const plain = stripMarkers(trimmed).trim();
  if (SECTION.test(plain)) return { kind: 'section' };
  const prefix = SECTION_PREFIX.exec(plain);
  if (prefix && isChordRow(tokenize(plain.slice(prefix[0].length)))) return { kind: 'row', spacing: 'spaced' };
  return isChordRow(tokenize(trimmed)) ? { kind: 'row', spacing: rowSpacing(stripMarkers(trimmed)) } : { kind: 'lyric' };
}

// ---------------------------------------------------------------------------
// Text formatting
// ---------------------------------------------------------------------------

type Style = 'bold' | 'italic' | 'underline';

interface Marker {
  line: number;
  start: number;
  length: number;
  token: string;
  style: Style;
}

const WORD = /[\p{L}\p{N}]/u;

/**
 * Pairs formatting markers across a stanza (bold choruses often span lines).
 * Markers are located in the visible text, so chords inside a word do not
 * affect word boundaries. Unpaired markers stay literal.
 */
function pairMarkers(texts: string[]): Marker[] {
  const paired: Marker[] = [];
  const open = new Map<string, Marker>();

  texts.forEach((text, line) => {
    // Italic never spans lines.
    open.delete('*');
    open.delete('_');
    const pattern = /\*\*|__|~~|\*|_/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const token = match[0];
      const before = text[match.index - 1] ?? '';
      const after = text[match.index + token.length] ?? '';
      const style: Style = token === '~~' ? 'underline' : token.length === 2 ? 'bold' : 'italic';
      const marker: Marker = { line, start: match.index, length: token.length, token, style };
      const opener = open.get(token);
      const italic = token.length === 1;
      if (opener && (!italic || (before.trim() && !WORD.test(after)))) {
        paired.push(opener, marker);
        open.delete(token);
      } else if (!italic || (after.trim() && !WORD.test(before))) {
        open.set(token, marker);
      }
    }
  });

  return paired;
}

// ---------------------------------------------------------------------------
// Lyric lines
// ---------------------------------------------------------------------------

interface Piece {
  chord?: Chord;
  open?: string;
  close?: string;
  /** Character range of the following text within the line's visible text. */
  from: number;
  to: number;
}

interface LyricDraft {
  visible: string;
  annotations: Array<[number, number]>;
  pieces: Piece[];
}

function draftLyric(tokens: Token[]): LyricDraft {
  let visible = '';
  const annotations: Array<[number, number]> = [];
  const pieces: Piece[] = [{ from: 0, to: 0 }];
  const current = () => pieces[pieces.length - 1];

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.kind === 'bracket' && token.chord) {
      current().to = visible.length;
      const piece: Piece = { chord: token.chord, from: visible.length, to: visible.length };
      // "(" immediately before a chord and ")" immediately after belong to the chord row.
      const previous = tokens[index - 1];
      if (previous?.kind === 'text' && /\(\s*$/.test(previous.text)) {
        const trimmed = visible.replace(/\(\s*$/, '');
        const last = current();
        last.to = Math.min(last.to, trimmed.length);
        visible = trimmed;
        piece.open = '(';
        piece.from = piece.to = visible.length;
      }
      const next = tokens[index + 1];
      if (next?.kind === 'text' && /^\s*\)/.test(next.text)) {
        piece.close = ')';
        tokens = [...tokens];
        tokens[index + 1] = { kind: 'text', text: next.text.replace(/^\s*\)/, '') };
      }
      pieces.push(piece);
    } else if (token.kind === 'bracket') {
      const text = `[${token.inner}]`;
      annotations.push([visible.length, visible.length + text.length]);
      visible += text;
    } else {
      visible += token.text;
    }
  }
  current().to = visible.length;
  return { visible, annotations, pieces };
}

function buildSegments(draft: LyricDraft, markers: Marker[]): LyricSegment[] {
  const { visible, annotations, pieces } = draft;
  const removed = new Set<number>();
  for (const marker of markers) {
    for (let i = 0; i < marker.length; i++) removed.add(marker.start + i);
  }

  return pieces
    .map(({ chord, open, close, from, to }): LyricSegment => ({ chord, open, close, spans: spansBetween(from, to) }))
    .filter(segment => segment.chord || segment.spans.length > 0);

  function spansBetween(from: number, to: number): TextSpan[] {
    const spans: TextSpan[] = [];
    let key = '';
    for (let i = from; i < to; i++) {
      if (removed.has(i)) continue;
      const style: Omit<TextSpan, 'text'> = {};
      for (let m = 0; m + 1 < markers.length; m += 2) {
        if (i > markers[m].start && i < markers[m + 1].start) style[markers[m].style] = true;
      }
      if (annotations.some(([start, end]) => i >= start && i < end)) style.annotation = true;
      const nextKey = JSON.stringify(style);
      if (spans.length > 0 && nextKey === key) spans[spans.length - 1].text += visible[i];
      else spans.push({ text: visible[i], ...style });
      key = nextKey;
    }
    return spans;
  }
}

/** Resolves stanza-wide markers into per-line pairs, using offsets local to each line. */
function formatStanza(drafts: LyricDraft[]): LyricSegment[][] {
  const markers = pairMarkers(drafts.map(draft => draft.visible));
  return drafts.map((draft, line) => {
    const local: Marker[] = [];
    for (let i = 0; i < markers.length; i += 2) {
      const [opener, closer] = [markers[i], markers[i + 1]];
      if (line < opener.line || line > closer.line) continue;
      // A pair spanning lines is represented on each line by virtual endpoints.
      local.push(
        line === opener.line ? opener : { ...opener, line, start: -1, length: 0 },
        line === closer.line ? closer : { ...closer, line, start: draft.visible.length, length: 0 },
      );
    }
    return buildSegments(draft, local);
  });
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

const BARE_CHORD_LINE_MIN = 2;

function looksLikeUnbracketedChords(text: string): boolean {
  const words = text.trim().split(/\s+/);
  const chords = words.filter(word => parseChord(word.replace(/^\(|\)$/g, '')));
  // A single capital ("A", "E") is ordinary Portuguese, so require a clear row.
  return words.length >= BARE_CHORD_LINE_MIN && chords.length === words.length
    && words.some(word => word.length > 1 || /\s{2,}/.test(text.trim()));
}

export function parseSong(source: string): SongDocument {
  const warnings: SongWarning[] = [];
  const warn = (code: WarningCode, line: number, message: string) => warnings.push({ code, line, message });

  const original = source.replace(/\r\n?/g, '\n').split('\n');
  const rows: Array<{ text: string; number: number }> = [];
  original.forEach((raw, index) => {
    if (/#mic#/i.test(raw)) warn('legacy-marker', index + 1, 'Marcador antigo #mic# ignorado.');
    if (/^\s*#mic#\s*$/i.test(raw)) return;
    rows.push({ text: raw.replace(LEGACY_MARKER, '').replace(/\s+$/, ''), number: index + 1 });
  });
  while (rows.length && !rows[0].text.trim()) rows.shift();
  while (rows.length && !rows[rows.length - 1].text.trim()) rows.pop();

  type Draft =
    | Exclude<SongLine, { kind: 'lyric' }>
    | { kind: 'draft'; group?: ChordItem[]; draft: LyricDraft };

  const drafts: Draft[] = [];
  /** A grouped chord row waiting for its lyric line; `opens` carries a bold/underline marker left open on it. */
  let pending: { items: ChordItem[]; number: number; opens: string } | null = null;
  let lastLabel = '';

  const flushPending = () => {
    if (!pending) return;
    if (pending.items.filter(item => item.kind === 'chord').length > 1) {
      warn('grouped-chords-without-lyric', pending.number, 'Acordes juntos sem linha de letra por baixo; mostrados como passagem.');
    }
    drafts.push({ kind: 'passage', items: pending.items });
    pending = null;
  };

  rows.forEach(({ text, number }, index) => {
    const trimmed = text.trim();
    if (!trimmed) {
      flushPending();
      lastLabel = '';
      drafts.push({ kind: 'blank' });
      return;
    }

    if ((trimmed.match(/\[/g)?.length ?? 0) !== (trimmed.match(/\]/g)?.length ?? 0)) {
      warn('unclosed-bracket', number, 'Parêntese reto por fechar.');
    }

    const plain = stripMarkers(trimmed).trim();
    if (SECTION.test(plain)) {
      flushPending();
      lastLabel = plain;
      drafts.push({ kind: 'section', label: plain });
      return;
    }

    const prefix = SECTION_PREFIX.exec(plain);
    if (prefix) {
      const rest = tokenize(plain.slice(prefix[0].length));
      if (isChordRow(rest)) {
        flushPending();
        lastLabel = '';
        drafts.push({ kind: 'passage', label: prefix[1], items: toChordItems(rest) });
        return;
      }
    }

    const tokens = tokenize(trimmed);
    for (const token of tokens) {
      if (token.kind === 'bracket' && !token.chord && /^\s*([a-g][#b]?(m|\d)*|(Do|Dó|Re|Ré|Mi|Fa|Fá|Sol|La|Lá|Si)[#b]?m?\d*)\s*$/.test(token.inner)) {
        warn('unknown-chord', number, `[${token.inner}] não é reconhecido como acorde.`);
      }
    }

    if (isChordRow(tokens)) {
      flushPending();
      const items = toChordItems(tokens);
      const spacing = rowSpacing(stripMarkers(trimmed));
      if (spacing === 'grouped') {
        if (INSTRUMENTAL_LABEL.test(lastLabel) && rows[index + 1]?.text.trim()) {
          warn('grouped-chords-after-instrumental-label', number, 'Acordes juntos depois de uma secção instrumental: ligados à linha seguinte. Separa-os com espaços se forem uma passagem.');
        }
        const opens = ['**', '__', '~~'].filter(marker => (trimmed.split(marker).length - 1) % 2 === 1).join('');
        pending = { items, number, opens };
      } else {
        if (spacing === 'mixed') warn('mixed-chord-spacing', number, 'Linha mistura acordes juntos e separados; mostrada como passagem.');
        const next = rows[index + 1]?.text.trim();
        if (next && !next.includes('[') && !SECTION.test(stripMarkers(next))) {
          warn('spaced-chords-above-lyric', number, 'Acordes separados logo acima da letra: tratados como passagem independente. Junta-os se pertencerem à linha de baixo.');
        }
        drafts.push({ kind: 'passage', items });
      }
      lastLabel = '';
      return;
    }

    if (!trimmed.includes('[') && looksLikeUnbracketedChords(plain)) {
      warn('unbracketed-chords', number, 'Parecem acordes sem parênteses retos; mantidos como texto.');
    }

    const leading: Token[] = pending?.opens ? [{ kind: 'text', text: pending.opens }] : [];
    drafts.push({ kind: 'draft', group: pending?.items, draft: draftLyric([...leading, ...tokens]) });
    pending = null;
    lastLabel = '';
  });
  flushPending();

  // Apply formatting stanza by stanza.
  const lines: SongLine[] = [];
  let stanza: Array<Extract<Draft, { kind: 'draft' }>> = [];
  let held: Draft[] = [];
  const flushStanza = () => {
    const formatted = formatStanza(stanza.map(entry => entry.draft));
    let next = 0;
    for (const entry of held) {
      if (entry.kind === 'draft') lines.push({ kind: 'lyric', group: entry.group, segments: formatted[next++] });
      else lines.push(entry);
    }
    stanza = [];
    held = [];
  };
  for (const entry of drafts) {
    if (entry.kind === 'blank') {
      flushStanza();
      lines.push(entry);
    } else {
      held.push(entry);
      if (entry.kind === 'draft') stanza.push(entry);
    }
  }
  flushStanza();

  return { lines, warnings };
}

// ---------------------------------------------------------------------------
// Queries and transposition
// ---------------------------------------------------------------------------

function* chordsOf(document: SongDocument): Generator<Chord> {
  for (const line of document.lines) {
    if (line.kind === 'passage') {
      for (const item of line.items) if (item.kind === 'chord') yield item.chord;
    } else if (line.kind === 'lyric') {
      for (const item of line.group ?? []) if (item.kind === 'chord') yield item.chord;
      for (const segment of line.segments) if (segment.chord) yield segment.chord;
    }
  }
}

/** Distinct chord names in order of appearance. */
export function extractChords(source: string): string[] {
  return [...new Set(Array.from(chordsOf(parseSong(source)), chord => chord.raw.trim()))];
}

/** The song's key, such as "G" or "Em", judged from all of its chords. */
export function detectKey(source: string): string | null {
  const key = estimateKey(Array.from(chordsOf(parseSong(source))));
  return key ? `${key.root}${key.minor ? 'm' : ''}` : null;
}

function songSpelling(source: string, semitones: number): AccidentalPreference | undefined {
  const document = parseSong(source);
  const chords = Array.from(chordsOf(document));
  if (chords.length === 0) return undefined;
  const written = chords.map(accidentalOf);
  const flats = written.filter(value => value === 'flat').length;
  const sharps = written.filter(value => value === 'sharp').length;
  const dominant: AccidentalPreference = flats > sharps ? 'flat' : sharps > flats ? 'sharp' : null;
  return preferenceForKey(keyOfChord(chords[0]), semitones, dominant);
}

/**
 * Rewrites only the chords of a song, spelling them consistently for the
 * destination key. Lyrics, annotations and spacing are returned unchanged.
 */
export function transposeSource(source: string, semitones: number): string {
  if (!Number.isInteger(semitones) || semitones % 12 === 0) return source;
  const spelling = songSpelling(source, semitones);
  return source.replace(/\[([^[\]]*)\]/g, (match, inner: string) => {
    const chord = parseChord(inner);
    return chord ? `[${formatChord(chord, semitones, spelling)}]` : match;
  });
}

function lineText(segments: LyricSegment[], keepBold: boolean): string {
  const text = segments
    .flatMap(segment => segment.spans)
    .map(span => (keepBold && span.bold ? `**${span.text}**` : span.text))
    .join('');
  // Adjacent bold spans (split by chords) join back into one.
  return keepBold ? text.replace(/\*\*\*\*/g, '') : text;
}

/** Lyrics without chords, for projection, search and descriptions. `keepBold` retains **chorus** marks. */
export function toLyricsText(source: string, { keepBold = false } = {}): string {
  const output: string[] = [];
  const { lines } = parseSong(source);
  lines.forEach((line, index) => {
    if (line.kind === 'blank') {
      if (output.length && output[output.length - 1] !== '') output.push('');
    } else if (line.kind === 'section') {
      if (!isInstrumentalSection(lines, index)) output.push(line.label);
    } else if (line.kind === 'lyric') {
      const text = lineText(line.segments, keepBold).replace(/[ \t]+/g, ' ').trim();
      if (text) output.push(text);
    }
  });
  return output.join('\n').trim();
}

/** A section label whose content is chords only. */
export function isInstrumentalSection(lines: SongLine[], index: number): boolean {
  const next = lines[index + 1];
  return next?.kind === 'passage';
}

// ---------------------------------------------------------------------------
// Legacy layouts
// ---------------------------------------------------------------------------

const PURE_CHORD_ROW = /^\s*(?:\[[^[\]]*\]\s*)+$/;

export type LegacyFixKind = 'attach-row' | 'separate-passage' | 'remove-marker';

/** One proposed change to an old layout, for a person to accept or skip. */
export interface LegacyFix {
  /** 1-based line in the source. */
  line: number;
  kind: LegacyFixKind;
  before: string;
  /** The new line; null removes it. */
  after: string | null;
  reason: string;
  /**
   * For a row that opens a stanza: the same chords kept as an introduction,
   * set apart from the lyric. Only the person knows which of the two it is.
   */
  asIntroduction?: string;
}

const REASONS: Record<LegacyFixKind, string> = {
  'attach-row': 'Acordes da linha de baixo: passam a aparecer por cima dela.',
  'separate-passage': 'Acordes sem letra por baixo (introdução ou passagem): ficam separados e continuam a aparecer sozinhos.',
  'remove-marker': 'Marcador antigo #mic#, que já não faz nada.',
};

/** The brackets of a row made only of chords, or null if it holds anything else. */
function chordBrackets(row: string): string[] | null {
  if (!PURE_CHORD_ROW.test(row)) return null;
  const brackets = row.match(/\[[^[\]]*\]/g)!;
  return brackets.every(bracket => parseChord(bracket.slice(1, -1))) ? brackets : null;
}

/**
 * Proposes, for human review, fixes for old layouts. Introductions are kept:
 *  - a spaced row directly above a lyric line is joined, so it belongs to that line
 *    (never after an instrumental label such as "Intro:");
 *  - a grouped row with no lyric below, or right after an instrumental label, is
 *    spaced out so it stays an independent passage;
 *  - the obsolete #mic# marker is removed.
 * Rows with anything but chords are left alone. Nothing applies these automatically.
 */
export function proposeLegacyFixes(source: string): LegacyFix[] {
  const rows = source.replace(/\r\n?/g, '\n').split('\n');
  const fixes = new Map<number, LegacyFix>();
  const propose = (line: number, kind: LegacyFixKind, after: string | null) => {
    if (!fixes.has(line) && after !== rows[line - 1]) fixes.set(line, { line, kind, before: rows[line - 1], after, reason: REASONS[kind] });
  };

  const warnings = parseSong(source).warnings;
  // A row that sits on a lyric is that line's chords, even if its spacing is mixed.
  const onLyric = new Set(warnings.filter(warning => warning.code === 'spaced-chords-above-lyric').map(warning => warning.line));
  for (const { code, line } of warnings) {
    const row = rows[line - 1];
    if (code === 'legacy-marker') {
      propose(line, 'remove-marker', /^\s*#mic#\s*$/i.test(row) ? null : row.replace(LEGACY_MARKER, ''));
      continue;
    }
    const brackets = chordBrackets(row);
    if (!brackets) continue;
    if (code === 'spaced-chords-above-lyric') {
      const above = stripMarkers((rows[line - 2] ?? '').trim()).trim();
      if (INSTRUMENTAL_LABEL.test(above)) continue;
      propose(line, 'attach-row', brackets.join(''));
      const fix = fixes.get(line);
      if (fix && !(rows[line - 2] ?? '').trim()) fix.asIntroduction = `${brackets.join(' ')}\n`;
    } else if (code === 'grouped-chords-without-lyric' || code === 'grouped-chords-after-instrumental-label' || (code === 'mixed-chord-spacing' && !onLyric.has(line))) {
      propose(line, 'separate-passage', brackets.join(' '));
    }
  }
  return [...fixes.values()].sort((a, b) => a.line - b.line);
}

/** Applies the accepted fixes; lines no fix names are untouched. */
export function applyLegacyFixes(source: string, fixes: LegacyFix[]): string {
  const rows = source.replace(/\r\n?/g, '\n').split('\n');
  const byLine = new Map(fixes.map(fix => [fix.line, fix]));
  return rows.flatMap((row, index) => {
    const fix = byLine.get(index + 1);
    if (!fix || fix.before !== row) return [row];
    return fix.after === null ? [] : [fix.after];
  }).join('\n');
}

/** The "join rows above lyrics" subset, kept for the read-only legacy report. */
export function proposeGroupedRows(source: string): { source: string; lines: number[] } {
  const fixes = proposeLegacyFixes(source).filter(fix => fix.kind === 'attach-row');
  return fixes.length ? { source: applyLegacyFixes(source, fixes), lines: fixes.map(fix => fix.line) } : { source, lines: [] };
}

/**
 * The lyrics the editor saves (owner's rule): a spaced chord row sitting on a
 * lyric line is joined, so it belongs to that line. A blank line or an "Intro:"
 * label keeps it a passage. Lyrics left as `stored` are not touched.
 */
export function savedLyrics(source: string, stored?: string): string {
  return source === stored ? source : proposeGroupedRows(source).source;
}
