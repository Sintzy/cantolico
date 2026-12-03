/** Server-side PDF layout of parsed songs, shared by the song and Mass exports. */
import * as fs from 'node:fs';
import * as path from 'node:path';

import * as fontkit from 'fontkit';
import { rgb, StandardFonts, type PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';

import { formatChord } from './chords';
import { isInstrumentalSection, parseSong, transposeSource, type ChordItem, type LyricSegment } from './song';

export interface SongFonts {
  regular: PDFFont;
  bold: PDFFont;
}

export async function loadSongFonts(doc: PDFDocument): Promise<SongFonts> {
  try {
    doc.registerFontkit(fontkit as unknown as Parameters<PDFDocument['registerFontkit']>[0]);
    const read = (name: string) => fs.readFileSync(path.join(process.cwd(), 'public', 'fonts', name));
    return {
      regular: await doc.embedFont(read('Montserrat-Regular.ttf')),
      bold: await doc.embedFont(read('Montserrat-Bold.ttf')),
    };
  } catch (error) {
    console.error('[PDF] Montserrat unavailable, using Helvetica', error);
    return {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
    };
  }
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

const INK = rgb(0.15, 0.15, 0.15);
const CHORD = rgb(0.1, 0.4, 0.7);
const LABEL = rgb(0.2, 0.3, 0.5);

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
  chord?: string;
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
  const chordRun = (text: string): Run => ({ text: pdfSafe(text, fonts.bold), font: fonts.bold, size: chordSize, color: CHORD });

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
        ? `${segment.open ?? ''}${formatChord(segment.chord, 0).trim()}${segment.close ?? ''}`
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
    Math.max(textWidth(atom), atom.chord ? measure(chordRun(atom.chord)) + chordSize * 0.4 : 0);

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
            if (atom.chord) drawRun(page, chordRun(atom.chord), cursor, top - chordSize);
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
      ? chordRun(formatChord(item.chord, 0).trim())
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
    draw: (page, x, top) => drawRun(page, { text: pdfSafe(text, fonts.bold), font: fonts.bold, size: fontSize + 1, color: LABEL }, x, top - fontSize - 3),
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
