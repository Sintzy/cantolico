"use client";

import { useLayoutEffect, type RefObject } from "react";

/** Narrower than this, two columns would wrap almost every line. */
const TWO_COLUMNS_FROM = 640;
/** How far the text may shrink, from the chosen size, to get a whole song on screen. */
const SHRINK = [1, 0.92, 0.85];

/**
 * Shows a whole song at once when the screen allows it: one column if it already
 * fits, else two. A song too long for both stays in one column, to be scrolled.
 */
export function useFitToScreen(
  scroller: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  tail: RefObject<HTMLElement | null>,
  size: number,
  /** Changes whenever what is shown changes. */
  shown: string,
) {
  useLayoutEffect(() => {
    // The dialog mounts its content a moment after the first effect.
    let observer: ResizeObserver | null = null;
    const frame = requestAnimationFrame(() => {
      const frameElement = scroller.current;
      const box = content.current;
      if (!frameElement || !box) return;

      const fit = () => {
        const style = getComputedStyle(frameElement);
        const room = frameElement.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        // Marked on the box: React may replace the sheet inside it on any render.
        const hasLyrics = box.querySelector(".song-sheet") !== null;
        const apply = (columns: 1 | 2, factor: number) => {
          box.style.fontSize = `${size * factor}rem`;
          box.style.maxWidth = columns === 2 ? "80rem" : "48rem";
          box.dataset.columns = String(columns);
          return box.offsetHeight <= room;
        };
        let fits = apply(1, 1);
        if (!fits && hasLyrics && frameElement.clientWidth >= TWO_COLUMNS_FROM) fits = SHRINK.some(factor => apply(2, factor));
        if (!fits) apply(1, 1);
        if (tail.current) tail.current.hidden = fits;
      };

      fit();
      observer = new ResizeObserver(fit);
      observer.observe(frameElement);
      void document.fonts?.ready.then(fit);
    });
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [scroller, content, tail, size, shown]);
}
