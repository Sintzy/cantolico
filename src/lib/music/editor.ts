/** Helpers for the song editor: syntax colouring, line explanations and chord suggestions. */
import { parseChord, preferenceForKey, transposeChord } from './chords';
import { detectKey, extractChords } from './song';

export type PieceKind = 'text' | 'chord' | 'annotation' | 'section' | 'marker';

export interface Piece {
  text: string;
  kind: PieceKind;
}

const PIECE = /(\[[^[\]\n]*\]|\*\*|__|~~|#mic#)/gi;
const SECTION_START = /^(\s*(?:\*\*)?)((?:Intro|Introdução|Ponte|Solo|Bridge|Instrumental|Interlude|Interlúdio|Refrão|Estrofe|Verso|Chorus|Verse|Pré-Refrão|Pre-Chorus|Coda|Outro|Final)(?:\s*\d+)?\s*:)/i;

/** Splits one source line into coloured pieces. Joined back together they equal the line. */
export function highlightLine(line: string): Piece[] {
  const pieces: Piece[] = [];
  let rest = line;
  const section = SECTION_START.exec(line);
  if (section) {
    if (section[1]) pieces.push({ text: section[1], kind: 'marker' });
    pieces.push({ text: section[2], kind: 'section' });
    rest = line.slice(section[0].length);
  }
  for (const part of rest.split(PIECE)) {
    if (!part) continue;
    if (part.startsWith('[') && part.endsWith(']')) {
      pieces.push({ text: part, kind: parseChord(part.slice(1, -1)) ? 'chord' : 'annotation' });
    } else if (/^(\*\*|__|~~|#mic#)$/i.test(part)) {
      pieces.push({ text: part, kind: 'marker' });
    } else {
      pieces.push({ text: part, kind: 'text' });
    }
  }
  return pieces;
}

const CHORDS_ONLY = /^[\s()|\-–/%.,:]*(?:\[[^[\]]*\][\s()|\-–/%.,:x×\d]*)+$/;

/** Plain-language description of how the line at `index` (0-based) will be read. */
export function explainLine(source: string, index: number): string {
  const lines = source.split('\n');
  const line = (lines[index] ?? '').replace(/\*\*|__|~~|#mic#/gi, '').trim();
  if (!line) return 'Linha em branco: separa estrofes.';
  if (SECTION_START.test(line) && !line.includes('[')) return 'Nome de secção.';
  const chords = (line.match(/\[[^[\]]*\]/g) ?? []).filter(bracket => parseChord(bracket.slice(1, -1)));
  if (chords.length === 0) return 'Letra sem acordes.';
  if (CHORDS_ONLY.test(line.replace(SECTION_START, ''))) {
    if (/\]\s+[([]/.test(line)) return 'Passagem: acordes separados por espaços, numa linha própria.';
    const below = (lines[index + 1] ?? '').trim();
    return below
      ? 'Acordes juntos: pertencem à linha de letra por baixo.'
      : 'Acordes sem letra por baixo: aparecem como passagem.';
  }
  return 'Acordes na posição exata da letra.';
}

const MAJOR_SCALE = ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'];
const MINOR_SCALE = ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'];
const PITCH: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

/** Chords already in the song, and the diatonic chords of its key. */
export function suggestChords(source: string): { used: string[]; inKey: string[] } {
  const used = extractChords(source);
  const name = detectKey(source);
  if (!name) return { used, inKey: ['C', 'F', 'G', 'Am', 'Dm', 'Em'] };
  const key = { root: name.replace(/m$/, ''), minor: name.endsWith('m') };
  const scale = key.minor ? MINOR_SCALE : MAJOR_SCALE;
  const shift = ((PITCH[key.root] ?? 0) - (key.minor ? 9 : 0) + 12) % 12;
  const written = key.root.includes('b') ? 'flat' : key.root.includes('#') ? 'sharp' : null;
  const spelling = preferenceForKey(key, 0, written);
  const inKey = shift === 0 ? scale : scale.map(name => transposeChord(name, shift, spelling));
  return { used, inKey };
}
