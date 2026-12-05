"use client";

import { useEffect, useRef, type ReactNode } from "react";

export interface StripSong { id: string; title: string; section?: string }

/** Where the list stands: every song one touch away, the current one kept in view. */
export function SongStrip({ songs, index, onGo, children }: { songs: StripSong[]; index: number; onGo: (index: number) => void; children?: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A dialog mounts its content a moment after the first effect.
    const frame = requestAnimationFrame(() => {
      const box = strip.current;
      const current = box?.children[index] as HTMLElement | undefined;
      if (box && current) box.scrollTo({ left: current.offsetLeft - (box.clientWidth - current.offsetWidth) / 2, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [index]);
  return (
    <nav aria-label="Ordem dos cânticos" className="flex items-center border-b border-stone-100">
      {children && <div className="shrink-0 border-r border-stone-100 py-2 pl-3 pr-2">{children}</div>}
      <div ref={strip} className="relative flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
        {songs.map((item, position) => (
          <button
            key={item.id}
            type="button"
            aria-current={position === index ? "step" : undefined}
            onClick={() => onGo(position)}
            className={`flex min-h-10 max-w-56 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium ${position === index ? "border-rose-700 bg-rose-700 text-white" : position < index ? "border-stone-100 bg-stone-50 text-stone-500" : "border-stone-200 bg-white text-stone-700"}`}
          >
            <span className="font-mono text-xs opacity-70">{position + 1}</span>
            <span className="truncate">{item.section || item.title}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
