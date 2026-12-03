/**
 * Chord grammar, spelling and transposition. This is the only place in the
 * codebase that decides what a chord is and how it moves.
 */

const NOTE_PITCH: Record<string, number> = {
  C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
};

export type AccidentalPreference = 'sharp' | 'flat' | null;

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Used when nothing indicates a preference. */
const DEFAULT_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

export const NOTE_LABELS_PT: Record<string, string> = {
  C: 'Do', 'C#': 'Do#', Db: 'Reb', D: 'Re', 'D#': 'Re#', Eb: 'Mib', E: 'Mi', F: 'Fa',
  'F#': 'Fa#', Gb: 'Solb', G: 'Sol', 'G#': 'Sol#', Ab: 'Lab', A: 'La', 'A#': 'La#', Bb: 'Sib', B: 'Si',
};

export interface Chord {
  /** Text exactly as written between the brackets. */
  raw: string;
  /** Root note with ASCII accidental, e.g. "F#" or "Bb". */
  root: string;
  /** Quality and extensions, untouched, e.g. "m7(b5)". */
  suffix: string;
  /** Slash-chord bass note, if any. */
  bass?: string;
}

const NOTE = '[A-G][#b♯♭]?';
const PAREN = '\\((?:add|maj|sus|omit|no|M|[#b♯♭+\\-]|\\d|[,/ ])+\\)';
const MODIFIER = `(?:maj|min|dim|aug|sus|add|omit|no|m|M|Δ|°|º|ø|\\+|-|\\d+|[#b♯♭](?=\\d)|\\/(?=\\d)|${PAREN})`;
const CHORD_RE = new RegExp(`^(${NOTE})(${MODIFIER}*)(?:\\/(${NOTE}))?$`);

const ascii = (note: string) => note.replace('♯', '#').replace('♭', 'b');

/** Parses the content of a bracket. Returns null for anything that is not a chord ([Bis], [Coro]…). */
export function parseChord(raw: string): Chord | null {
  const match = CHORD_RE.exec(raw.trim());
  if (!match) return null;
  const [, root, suffix, bass] = match;
  return { raw, root: ascii(root), suffix, bass: bass ? ascii(bass) : undefined };
}

export const isChord = (raw: string): boolean => parseChord(raw) !== null;

const mod12 = (value: number) => ((value % 12) + 12) % 12;

function namesFor(preference: AccidentalPreference): string[] {
  if (preference === 'sharp') return SHARP_NAMES;
  if (preference === 'flat') return FLAT_NAMES;
  return DEFAULT_NAMES;
}

function shiftNote(note: string, semitones: number, preference: AccidentalPreference): string {
  return namesFor(preference)[mod12(NOTE_PITCH[note] + semitones)];
}

export function accidentalOf(chord: Pick<Chord, 'root' | 'bass'>): AccidentalPreference {
  const notes = `${chord.root[1] ?? ''}${chord.bass?.[1] ?? ''}`;
  if (notes.includes('#')) return 'sharp';
  if (notes.includes('b')) return 'flat';
  return null;
}

export interface SongKey {
  root: string;
  minor: boolean;
}

export const keyOfChord = (chord: Chord): SongKey => ({
  root: chord.root,
  minor: /^(m(?!aj)|min|-)/.test(chord.suffix),
});

/**
 * Chooses sharps or flats for the destination key, following its key
 * signature. Keys without a signature (C, Am) and F#/Gb follow how the song
 * was originally written.
 */
export function preferenceForKey(
  key: SongKey,
  semitones: number,
  written: AccidentalPreference,
): AccidentalPreference {
  const relativeMajor = mod12(NOTE_PITCH[key.root] + semitones + (key.minor ? 3 : 0));
  if ([5, 10, 3, 8, 1].includes(relativeMajor)) return 'flat';
  if ([7, 2, 9, 4, 11].includes(relativeMajor)) return 'sharp';
  if (relativeMajor === 6) return written ?? 'sharp';
  return written;
}

const isNoOp = (semitones: number) => !Number.isInteger(semitones) || mod12(semitones) === 0;

export function formatChord(chord: Chord, semitones: number, preference?: AccidentalPreference): string {
  // Whole octaves (and invalid shifts) keep the author's spelling untouched.
  if (isNoOp(semitones)) return chord.raw;
  const spelling = preference === undefined ? accidentalOf(chord) : preference;
  const bass = chord.bass ? `/${shiftNote(chord.bass, semitones, spelling)}` : '';
  return `${shiftNote(chord.root, semitones, spelling)}${chord.suffix}${bass}`;
}

/** Transposes one chord name. Text that is not a chord is returned unchanged. */
export function transposeChord(name: string, semitones: number, preference?: AccidentalPreference): string {
  const chord = parseChord(name);
  return chord ? formatChord(chord, semitones, preference) : name;
}

export function transposeKey(note: string | null, semitones: number, minor = false): string | null {
  if (!note) return null;
  if (!(note in NOTE_PITCH) || isNoOp(semitones)) return note;
  const written = accidentalOf({ root: note });
  return shiftNote(note, semitones, preferenceForKey({ root: note, minor }, semitones, written));
}

/** A stored key name such as "Am" moved by semitones; anything unrecognised is kept. */
export function shiftKeyName(name: string, semitones: number): string {
  const match = /^([A-G][#b]?)(m?)$/.exec(name.trim());
  if (!match) return name;
  return `${transposeKey(match[1], semitones, Boolean(match[2]))}${match[2]}`;
}

export function formatKeyLabel(note: string | null): string {
  if (!note) return 'Sem tom';
  const portuguese = NOTE_LABELS_PT[note];
  return portuguese ? `${note} (${portuguese})` : note;
}
