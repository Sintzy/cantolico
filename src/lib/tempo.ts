export const MIN_BPM = 40;
export const MAX_BPM = 220;
export const DEFAULT_BPM = 80;

export const clampBpm = (bpm: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));

/** A pause this long starts a new count. */
const TAP_GAP_MS = 2000;
const TAPS_USED = 5;

/** The taps still counting, after adding one at `now` (milliseconds). */
export function addTap(taps: number[], now: number): number[] {
  const last = taps[taps.length - 1];
  return last === undefined || now - last > TAP_GAP_MS ? [now] : [...taps, now].slice(-TAPS_USED);
}

export function tappedBpm(taps: number[]): number | null {
  if (taps.length < 2) return null;
  return clampBpm(60_000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
}
