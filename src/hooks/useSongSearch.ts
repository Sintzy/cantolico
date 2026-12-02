"use client";

import { useCallback, useEffect, useState } from "react";

export interface SongSearchResult {
  id: string;
  title: string;
  slug?: string | null;
  mainInstrument?: string | null;
  tags?: string[] | null;
  moments?: string[] | null;
}

type Status = "idle" | "loading" | "done" | "error";

interface Options {
  limit?: number;
  delayMs?: number;
}

/**
 * Debounced song search. A newer query aborts the older request, so late answers
 * can never overwrite current ones. Fuse.js is only downloaded once someone searches.
 */
export function useSongSearch<T extends SongSearchResult = SongSearchResult>(query: string, { limit = 20, delayMs = 300 }: Options = {}) {
  const term = query.trim();
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ term: string; results: T[]; failed: boolean } | null>(null);

  useEffect(() => {
    if (!term) {
      setAnswer(null);
      return;
    }
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const [response, fuseModule] = await Promise.all([
          fetch(`/api/musics/search?q=${encodeURIComponent(term)}&limit=${limit}`, { signal: controller.signal }),
          // Re-ranking is a refinement: the server order is still useful without it.
          import("fuse.js").catch(() => null),
        ]);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const pool: T[] = Array.isArray(data?.songs) ? data.songs : [];

        let results = pool;
        if (fuseModule && pool.length > 1) {
          const fuse = new fuseModule.default(pool, { keys: ["title"], threshold: 0.45, ignoreLocation: true });
          const ranked = fuse.search(term).map((match) => match.item);
          // The server may have matched on something other than the title; keep those after.
          const seen = new Set(ranked.map((song) => song.id));
          results = [...ranked, ...pool.filter((song) => !seen.has(song.id))];
        }
        if (!controller.signal.aborted) setAnswer({ term, results, failed: false });
      } catch {
        if (!controller.signal.aborted) setAnswer({ term, results: [], failed: true });
      }
    }, delayMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, limit, delayMs, attempt]);

  const retry = useCallback(() => {
    setAnswer(null);
    setAttempt((value) => value + 1);
  }, []);

  const current = answer && answer.term === term ? answer : null;
  const status: Status = !term ? "idle" : !current ? "loading" : current.failed ? "error" : "done";

  return { status, results: current?.results ?? [], retry };
}
