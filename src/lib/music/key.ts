/**
 * Which key a song is in, judged from all of its chords: how well they fit each
 * major and minor scale, weighted towards the tonic and dominant and towards
 * the chords the song starts and, above all, ends on.
 */
import { pitchOf, noteName, type Chord, type SongKey } from './chords';

type Quality = 'major' | 'minor' | 'diminished' | 'open';

/** A major chord with a minor seventh (D7, D9, D13) pulls towards another chord. */
const isDominantSeventh = (chord: Chord) => qualityOf(chord) === 'major' && /^(7|9|11|13)/.test(chord.suffix);

function qualityOf({ suffix }: Chord): Quality {
  if (/^(dim|°|º|ø)|b5/.test(suffix)) return 'diminished';
  if (/^(m(?!aj)|min|-)/.test(suffix)) return 'minor';
  // Suspended and power chords have no third, so they fit either quality.
  if (/sus|^5$/.test(suffix)) return 'open';
  return 'major';
}

/** Semitones above the tonic → the qualities that belong there, with their weight. */
type Scale = Record<number, Partial<Record<Quality, number>>>;

const MAJOR: Scale = {
  0: { major: 3 }, 2: { minor: 1 }, 4: { minor: 1 }, 5: { major: 1.8 },
  7: { major: 2 }, 9: { minor: 1 }, 11: { diminished: 1 },
};
// Natural minor, plus the major V of the harmonic minor.
const MINOR: Scale = {
  0: { minor: 3 }, 2: { diminished: 1 }, 3: { major: 1 }, 5: { minor: 1.8 },
  7: { major: 2, minor: 1 }, 8: { major: 1 }, 10: { major: 1 },
};

/** A chord on a scale degree but of another quality (a secondary dominant, say). */
const BORROWED = 0.3;
const FOREIGN = -0.8;
const ENDS_HOME = 0.5;
const STARTS_HOME = 0.4;

function fit(chord: Chord, tonic: number, scale: Scale) {
  const degree = scale[(pitchOf(chord.root) - tonic + 12) % 12];
  if (!degree) return FOREIGN;
  // A dominant seventh belongs on the fifth degree; elsewhere it points away.
  if (isDominantSeventh(chord) && (pitchOf(chord.root) - tonic + 12) % 12 !== 7) return BORROWED;
  const quality = qualityOf(chord);
  return quality === 'open' ? Math.max(...Object.values(degree)) : degree[quality] ?? BORROWED;
}

export function estimateKey(chords: Chord[]): SongKey | null {
  if (chords.length === 0) return null;
  const first = chords[0];
  const last = chords[chords.length - 1];
  // In a fragment of two or three chords the last one is not yet an ending.
  const ending = ENDS_HOME * Math.min(1, (chords.length - 1) / 4);
  let best: { tonic: number; minor: boolean; score: number } | null = null;

  for (let tonic = 0; tonic < 12; tonic++) {
    for (const minor of [false, true]) {
      const scale = minor ? MINOR : MAJOR;
      const home = (chord: Chord) => pitchOf(chord.root) === tonic && !isDominantSeventh(chord) && ['open', minor ? 'minor' : 'major'].includes(qualityOf(chord));
      const score = chords.reduce((sum, chord) => sum + fit(chord, tonic, scale), 0) / chords.length
        + (home(last) ? ending : 0)
        + (home(first) ? STARTS_HOME : 0);
      if (!best || score > best.score) best = { tonic, minor, score };
    }
  }

  const { tonic, minor } = best!;
  // Spell the tonic as the author did, if they wrote it.
  const written = chords.find(chord => pitchOf(chord.root) === tonic)?.root;
  return { root: written ?? noteName(tonic), minor };
}
