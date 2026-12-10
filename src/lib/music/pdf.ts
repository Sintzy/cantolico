/** Server-side PDF layout of parsed songs, shared by the song and Mass exports. */
import * as fs from 'node:fs';
import * as path from 'node:path';

import * as fontkit from 'fontkit';
import { rgb, StandardFonts, type PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';

import { chordLabel } from './chords';
import { isInstrumentalSection, parseSong, transposeSource, type ChordItem, type LyricSegment } from './song';

export interface SongFonts {
  /** DM Sans, the site's text face. */
  regular: PDFFont;
  /** DM Sans SemiBold: chords, labels and emphasis. */
  bold: PDFFont;
  /** Instrument Serif, the site's titles. */
  display: PDFFont;
}

/** The site's colours (stone and rose), so every export looks like Cantólico. */
export const PDF_COLORS = {
  ink: rgb(28 / 255, 25 / 255, 23 / 255),
  muted: rgb(120 / 255, 113 / 255, 108 / 255),
  rule: rgb(231 / 255, 229 / 255, 228 / 255),
  accent: rgb(190 / 255, 18 / 255, 60 / 255),
  chord: rgb(29 / 255, 78 / 255, 216 / 255),
  passing: rgb(120 / 255, 113 / 255, 108 / 255),
};

const assetCache = new Map<string, Promise<Uint8Array | null>>();

/**
 * A file of public/. Serverless functions are not shipped with public/, so
 * there it is asked from the site itself (a fixed origin, never the request's).
 */
export async function readPublicAsset(name: string): Promise<Uint8Array | null> {
  try {
    return fs.readFileSync(path.join(process.cwd(), 'public', name));
  } catch {
    // Not on disk: fetched below.
  }
  let pending = assetCache.get(name);
  if (!pending) {
    const origin = (process.env.NEXT_PUBLIC_SITE_URL || 'https://cantolico.pt').replace(/\/$/, '');
    pending = fetch(`${origin}/${name}`)
      .then(async response => (response.ok ? new Uint8Array(await response.arrayBuffer()) : null))
      .catch(() => null);
    assetCache.set(name, pending);
  }
  const bytes = await pending;
  if (!bytes) assetCache.delete(name);
  return bytes;
}

export async function loadSongFonts(doc: PDFDocument): Promise<SongFonts> {
  doc.registerFontkit(fontkit as unknown as Parameters<PDFDocument['registerFontkit']>[0]);
  const [regular, bold, display] = await Promise.all(
    ['DMSans-Regular.ttf', 'DMSans-SemiBold.ttf', 'InstrumentSerif-Regular.ttf'].map(name => readPublicAsset(`fonts/${name}`)),
  );
  if (regular && bold && display) {
    try {
      return { regular: await doc.embedFont(regular), bold: await doc.embedFont(bold), display: await doc.embedFont(display) };
    } catch (error) {
      console.error('[PDF] Site fonts could not be embedded', error);
    }
  } else {
    console.error('[PDF] Site fonts unavailable, using Helvetica');
  }
  return {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    display: await doc.embedFont(StandardFonts.TimesRoman),
  };
}

const characterSets = new WeakMap<PDFFont, Set<number>>();

/** Replaces characters the font cannot encode, so one odd glyph never breaks an export. */
export function pdfSafe(text: string, font: PDFFont): string {
  let supported = characterSets.get(font);
  if (!supported) {
    supported = new Set(font.getCharacterSet());
    characterSets.set(font, supported);
  }
  return Array.from(text.replaceAll('♯', '#').replaceAll('♭', 'b').replace(/[\t\r\n]/g, ' '))
    .map(character => (supported!.has(character.codePointAt(0)!) ? character : '?'))
    .join('');
}

const { ink: INK, chord: CHORD, passing: PASSING } = PDF_COLORS;
/** Section labels share the chord colour, as on the site. */
const LABEL = CHORD;

export interface Block {
  height: number;
  /** Blank space between stanzas; dropped at the top of a column. */
  spacer?: boolean;
  /** Must stay in the same column as the following block. */
  keepWithNext?: boolean;
  draw: (page: PDFPage, x: number, top: number) => void;
}

interface Run {
  text: string;
  font: PDFFont;
  size: number;
  color: ReturnType<typeof rgb>;
  underline?: boolean;
}

interface Atom {
  chord?: Run;
  runs: Run[];
  /** True when the line may wrap after this atom. */
  breakable: boolean;
}

export interface SongLayoutOptions {
  fonts: SongFonts;
  width: number;
  fontSize: number;
  showChords?: boolean;
  transpose?: number;
}

export function layoutSong(source: string, options: SongLayoutOptions): Block[] {
  const { fonts, width, fontSize, showChords = true, transpose = 0 } = options;
  const chordSize = fontSize - 1;
  const lineHeight = fontSize * 1.35;
  const chordHeight = chordSize * 1.3;
  const measure = (run: Run) => run.font.widthOfTextAtSize(run.text, run.size);
  const chordRun = (text: string, passing = false): Run => (passing
    ? { text: pdfSafe(text, fonts.regular), font: fonts.regular, size: chordSize * 0.8, color: PASSING }
    : { text: pdfSafe(text, fonts.bold), font: fonts.bold, size: chordSize, color: CHORD });

  const drawRun = (page: PDFPage, run: Run, x: number, y: number) => {
    page.drawText(run.text, { x, y, size: run.size, font: run.font, color: run.color });
    if (run.underline) {
      page.drawLine({ start: { x, y: y - 1.5 }, end: { x: x + measure(run), y: y - 1.5 }, thickness: 0.6, color: run.color });
    }
  };

  /** Greedy wrap of unbreakable groups into visual lines. */
  function wrap<T>(items: T[], widthOf: (item: T) => number, breakableAfter: (item: T) => boolean): T[][] {
    const groups: T[][] = [[]];
    for (const item of items) {
      groups[groups.length - 1].push(item);
      if (breakableAfter(item)) groups.push([]);
    }
    const lines: T[][] = [[]];
    let used = 0;
    for (const group of groups.filter(group => group.length)) {
      const size = group.reduce((sum, item) => sum + widthOf(item), 0);
      if (used > 0 && used + size > width) {
        lines.push([]);
        used = 0;
      }
      lines[lines.length - 1].push(...group);
      used += size;
    }
    return lines.filter(line => line.length);
  }

  function atomsOf(segments: LyricSegment[]): Atom[] {
    const atoms: Atom[] = [];
    for (const segment of segments) {
      const chord = segment.chord && showChords
        ? chordRun(`${segment.open ?? ''}${chordLabel(segment.chord)}${segment.close ?? ''}`, segment.chord.passing)
        : undefined;
      const words: Atom[] = [];
      for (const span of segment.spans) {
        const font = span.bold ? fonts.bold : fonts.regular;
        for (const piece of span.text.match(/\S+\s*|\s+/g) ?? []) {
          words.push({
            runs: [{ text: pdfSafe(piece, font), font, size: fontSize, color: INK, underline: span.underline }],
            breakable: /\s$/.test(piece),
          });
        }
      }
      if (!words.length) words.push({ runs: [], breakable: false });
      words[0].chord = chord;
      atoms.push(...words);
    }
    return atoms;
  }

  const textWidth = (atom: Atom) => atom.runs.reduce((sum, run) => sum + measure(run), 0);
  const atomWidth = (atom: Atom) =>
    Math.max(textWidth(atom), atom.chord ? measure(atom.chord) + chordSize * 0.4 : 0);

  function lyricBlocks(segments: LyricSegment[]): Block[] {
    const atoms = atomsOf(segments);
    // A single word wider than the column is allowed to overflow rather than vanish.
    return wrap(atoms, atomWidth, atom => atom.breakable).map(line => {
      const chorded = line.some(atom => atom.chord);
      return {
        height: lineHeight + (chorded ? chordHeight : 0),
        draw: (page, x, top) => {
          const baseline = top - (chorded ? chordHeight : 0) - fontSize;
          let cursor = x;
          for (const atom of line) {
            if (atom.chord) drawRun(page, atom.chord, cursor, top - chordSize);
            let inner = cursor;
            for (const run of atom.runs) {
              drawRun(page, run, inner, baseline);
              inner += measure(run);
            }
            cursor += atomWidth(atom);
          }
        },
      };
    });
  }

  function rowBlocks(items: ChordItem[], gap: number): Block[] {
    const runs = items.map(item => (item.kind === 'chord'
      ? chordRun(chordLabel(item.chord), item.chord.passing)
      : { text: pdfSafe(item.text, fonts.regular), font: fonts.regular, size: chordSize, color: INK }));
    return wrap(runs, run => measure(run) + gap, () => true).map(line => ({
      height: chordHeight,
      draw: (page, x, top) => {
        let cursor = x;
        for (const run of line) {
          drawRun(page, run, cursor, top - chordSize);
          cursor += measure(run) + gap;
        }
      },
    }));
  }

  const label = (text: string): Block => ({
    height: lineHeight + 4,
    keepWithNext: true,
    draw: (page, x, top) => drawRun(page, { text: pdfSafe(text, fonts.bold), font: fonts.bold, size: fontSize - 0.5, color: LABEL }, x, top - fontSize - 3),
  });

  const { lines } = parseSong(showChords ? transposeSource(source, transpose) : source);
  const blocks: Block[] = [];
  lines.forEach((line, index) => {
    if (line.kind === 'blank') {
      blocks.push({ height: lineHeight * 0.6, spacer: true, draw: () => {} });
    } else if (line.kind === 'section') {
      if (showChords || !isInstrumentalSection(lines, index)) blocks.push(label(line.label));
    } else if (line.kind === 'passage') {
      if (!showChords) return;
      if (line.label) blocks.push(label(line.label));
      blocks.push(...rowBlocks(line.items, chordSize));
    } else {
      if (showChords && line.group) {
        blocks.push(...rowBlocks(line.group, chordSize * 0.35).map(block => ({ ...block, keepWithNext: true })));
      }
      blocks.push(...lyricBlocks(line.segments));
    }
  });
  return blocks;
}

export const blocksHeight = (blocks: Block[]) => blocks.reduce((sum, block) => sum + block.height, 0);

export interface Frame {
  page: PDFPage;
  x: number;
  top: number;
  bottom: number;
}

/**
 * Draws blocks top to bottom, asking for a new frame (next column or page) when
 * one fills up. Returns where the last frame ended, so content can continue.
 */
export function flowBlocks(blocks: Block[], first: Frame, next: () => Frame): Frame & { y: number } {
  let frame = first;
  let y = frame.top;
  for (let index = 0; index < blocks.length; index++) {
    // Measure the run of blocks that must stay together.
    let needed = blocks[index].height;
    for (let i = index; blocks[i]?.keepWithNext && blocks[i + 1]; i++) needed += blocks[i + 1].height;
    if (y - needed < frame.bottom && y < frame.top) {
      frame = next();
      y = frame.top;
    }
    const block = blocks[index];
    if (block.spacer && y === frame.top) continue;
    block.draw(frame.page, frame.x, y);
    y -= block.height;
  }
  return { ...frame, y };
}
