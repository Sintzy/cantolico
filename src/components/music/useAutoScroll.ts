"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** Pixels per second. Slow enough at the bottom for a long, quiet song. */
export const SPEEDS = [6, 10, 15, 21, 28, 38, 50, 66] as const;
const DEFAULT_SPEED = 2;
const key = (songId: string) => `autoscroll:${songId}`;

/**
 * Scrolls a song by itself. The speed is remembered per song, so what was set
 * in rehearsal is there during the celebration. A finger on the screen holds it.
 */
export function useAutoScroll(scroller: RefObject<HTMLElement | null>, songId: string) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const held = useRef(false);

  useEffect(() => {
    const stored = localStorage.getItem(key(songId));
    setSpeed(stored !== null && SPEEDS[Number(stored)] ? Number(stored) : DEFAULT_SPEED);
    setPlaying(false);
  }, [songId]);

  useEffect(() => {
    const element = scroller.current;
    if (!playing || !element) return;
    let frame = 0;
    let last: number | null = null;
    let pending = 0;
    const tick = (now: number) => {
      // A background tab pauses frames; don't jump when it comes back.
      const elapsed = last === null ? 0 : Math.min(now - last, 500);
      last = now;
      if (!held.current) {
        pending += (SPEEDS[speed] * elapsed) / 1000;
        const whole = Math.floor(pending);
        if (whole) {
          pending -= whole;
          element.scrollTop += whole;
        }
        if (element.scrollTop + element.clientHeight >= element.scrollHeight - 1) return setPlaying(false);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, scroller]);

  const step = (direction: -1 | 1) => {
    const next = Math.max(0, Math.min(SPEEDS.length - 1, speed + direction));
    setSpeed(next);
    localStorage.setItem(key(songId), String(next));
  };

  return { playing, setPlaying, speed, step, held };
}
