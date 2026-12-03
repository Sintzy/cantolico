"use client";

import { useCallback, useEffect, useState } from "react";

import type { SongHit } from "@/lib/song-search";

type Status = "idle" | "loading" | "done" | "error";

interface Options {
  limit?: number;
  delayMs?: number;
  /** Lifts songs of this liturgical moment. */
  moment?: string | null;
}

/**
 * Debounced search of titles, authors, tags and lyrics. A newer query aborts the
 * older request, so late answers can never overwrite current ones.
 */
export function useSongSearch(query: string, { limit = 20, delayMs = 300, moment }: Options = {}) {
  const term = query.trim();
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ term: string; results: SongHit[]; failed: boolean } | null>(null);

  useEffect(() => {
    if (!term) {
      setAnswer(null);
      return;
    }
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: term, limit: String(limit), ...(moment ? { momento: moment } : {}) });
        const response = await fetch(`/api/musics/search?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!controller.signal.aborted) setAnswer({ term, results: Array.isArray(data?.songs) ? data.songs : [], failed: false });
      } catch {
        if (!controller.signal.aborted) setAnswer({ term, results: [], failed: true });
      }
    }, delayMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, limit, delayMs, moment, attempt]);

  const retry = useCallback(() => {
    setAnswer(null);
    setAttempt((value) => value + 1);
  }, []);

  const current = answer && answer.term === term ? answer : null;
  const status: Status = !term ? "idle" : !current ? "loading" : current.failed ? "error" : "done";

  return { status, results: current?.results ?? [], retry };
}
