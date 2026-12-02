'use client';

import { useEffect, useState } from 'react';
import { useSongSearch } from '@/hooks/useSongSearch';

/** Músicas a escolher: as mais recentes, ou os resultados da pesquisa. */
export function useSongChoices(open: boolean) {
  const [query, setQuery] = useState('');
  const search = useSongSearch<any>(query, { limit: 20 });
  const [recent, setRecent] = useState<any[] | null>(null);
  const [recentFailed, setRecentFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const hasRecent = recent !== null;

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open || hasRecent) return;
    const controller = new AbortController();
    setRecentFailed(false);
    // Uma pesquisa vazia devolve as músicas mais recentes.
    fetch('/api/musics/search?q=&limit=30', { signal: controller.signal })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(data => setRecent(data.songs || []))
      .catch(() => {
        if (!controller.signal.aborted) setRecentFailed(true);
      });
    return () => controller.abort();
  }, [open, hasRecent, attempt]);

  const isTyping = query.trim() !== '';
  const songs: any[] = isTyping ? search.results : recent ?? [];

  return {
    query,
    setQuery,
    isTyping,
    songs,
    loading: isTyping ? search.status === 'loading' : recent === null && !recentFailed,
    failed: isTyping ? search.status === 'error' : recentFailed,
    retry: () => (isTyping ? search.retry() : setAttempt(value => value + 1)),
  };
}
