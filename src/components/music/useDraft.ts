"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { SongFormValue } from "./song-form";

const hasContent = (song: SongFormValue) => Boolean(song.title.trim() || song.markdown.trim());

/**
 * Keeps a new song's text in this browser so a reload or an accidental close
 * does not lose it. A saved draft is only applied when the writer asks.
 */
export function useDraft(key: string, value: SongFormValue, apply: (draft: SongFormValue) => void) {
  const [pending, setPending] = useState<SongFormValue | null>(null);
  const ready = useRef(false);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null") as SongFormValue | null;
      if (stored && typeof stored.markdown === "string" && hasContent(stored)) setPending(stored);
    } catch {
      localStorage.removeItem(key);
    }
    ready.current = true;
  }, [key]);

  useEffect(() => {
    if (!ready.current || pending || !hasContent(value)) return;
    const timer = setTimeout(() => localStorage.setItem(key, JSON.stringify(value)), 600);
    return () => clearTimeout(timer);
  }, [key, value, pending]);

  const clear = useCallback(() => localStorage.removeItem(key), [key]);

  return {
    pending,
    restore: () => { if (pending) apply(pending); setPending(null); },
    discard: () => { clear(); setPending(null); },
    clear,
  };
}

/** Warns before leaving the page while there are unsaved changes. */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}
