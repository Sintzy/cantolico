"use client";

import { useEffect, useState } from 'react';

const SCALE_KEY = 'song-font-scale';
export const SCALES = [0.85, 1, 1.15, 1.3, 1.5, 1.75] as const;

/** Reading aids for musicians: text size (remembered) and keeping the screen awake. */
export function useStageSettings() {
  const [scale, setScale] = useState<number>(1);
  const [keepAwake, setKeepAwake] = useState(false);
  const [canKeepAwake, setCanKeepAwake] = useState(false);

  useEffect(() => {
    const stored = Number(localStorage.getItem(SCALE_KEY));
    if (SCALES.includes(stored as (typeof SCALES)[number])) setScale(stored);
    setCanKeepAwake('wakeLock' in navigator);
  }, []);

  useEffect(() => {
    if (!keepAwake) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    // The browser drops the lock when the tab is hidden, so ask again on return.
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) await lock.release();
        else sentinel = lock;
      } catch {
        setKeepAwake(false);
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', request);
      void sentinel?.release();
    };
  }, [keepAwake]);

  const step = (direction: -1 | 1) => {
    const index = SCALES.indexOf(scale as (typeof SCALES)[number]);
    const next = SCALES[Math.max(0, Math.min(SCALES.length - 1, index + direction))];
    setScale(next);
    localStorage.setItem(SCALE_KEY, String(next));
  };

  return { scale, step, keepAwake, setKeepAwake, canKeepAwake };
}
