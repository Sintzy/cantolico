"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { addTap, clampBpm, DEFAULT_BPM, tappedBpm } from "@/lib/tempo";

export const METERS = [2, 3, 4, 6] as const;

/** How far ahead clicks are handed to the audio clock, which keeps them steady. */
const AHEAD_SECONDS = 0.12;

function click(audio: AudioContext, time: number, accent: boolean) {
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.frequency.value = accent ? 1600 : 1000;
  volume.gain.setValueAtTime(accent ? 0.5 : 0.3, time);
  volume.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
  tone.connect(volume).connect(audio.destination);
  tone.start(time);
  tone.stop(time + 0.06);
}

/**
 * A metronome whose tempo and meter are remembered on this device for each
 * song. It stops when the song changes, so it never starts clicking by itself.
 */
export function useMetronome(songKey: string) {
  const [tempo, setTempo] = useState({ bpm: DEFAULT_BPM, meter: 4 });
  const [running, setRunning] = useState(false);
  /** The beat of the bar being played, or -1. */
  const [beat, setBeat] = useState(-1);
  // It may be opened in the middle of a celebration: the beat is only seen until sound is asked for.
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const audible = useRef(sound);
  const taps = useRef<number[]>([]);
  audible.current = sound;

  const storageKey = `song-tempo:${songKey}`;
  useEffect(() => {
    setRunning(false);
    taps.current = [];
    let stored: { bpm?: unknown; meter?: unknown } = {};
    try { stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}") ?? {}; } catch { /* A damaged entry just means the defaults. */ }
    setTempo({
      bpm: typeof stored.bpm === "number" ? clampBpm(stored.bpm) : DEFAULT_BPM,
      meter: METERS.find(value => value === stored.meter) ?? 4,
    });
  }, [storageKey]);

  const change = useCallback((patch: Partial<typeof tempo>) => {
    setTempo(current => {
      const next = { ...current, ...patch };
      next.bpm = clampBpm(next.bpm);
      localStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    });
  }, [storageKey]);

  const start = () => {
    // Browsers only allow sound from a context woken by a touch.
    audio.current ??= new AudioContext();
    void audio.current.resume();
    setRunning(true);
  };

  useEffect(() => {
    const context = audio.current;
    if (!running || !context) return;
    let next = context.currentTime + 0.05;
    let count = 0;
    const shown: number[] = [];
    const schedule = () => {
      // After the tab was asleep, carry on from now instead of rushing to catch up.
      if (next < context.currentTime) next = context.currentTime + 0.05;
      while (next < context.currentTime + AHEAD_SECONDS) {
        const position = count % tempo.meter;
        if (audible.current) click(context, next, position === 0);
        shown.push(window.setTimeout(() => setBeat(position), (next - context.currentTime) * 1000));
        next += 60 / tempo.bpm;
        count += 1;
      }
      shown.splice(0, Math.max(0, shown.length - 4));
    };
    schedule();
    const timer = window.setInterval(schedule, 25);
    return () => {
      window.clearInterval(timer);
      shown.forEach(id => window.clearTimeout(id));
      setBeat(-1);
    };
  }, [running, tempo]);

  useEffect(() => () => { void audio.current?.close(); audio.current = null; }, []);

  const tapTempo = () => {
    taps.current = addTap(taps.current, performance.now());
    const bpm = tappedBpm(taps.current);
    if (bpm) change({ bpm });
  };

  return {
    ...tempo, running, beat, sound,
    setSound,
    setBpm: (bpm: number) => change({ bpm }),
    setMeter: (meter: number) => change({ meter }),
    tapTempo,
    toggle: () => (running ? setRunning(false) : start()),
  };
}
