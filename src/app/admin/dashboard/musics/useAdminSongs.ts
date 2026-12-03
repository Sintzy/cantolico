'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminSong } from './types';

const PAGE_SIZE = 10;

async function fetchSongsPage(page: number, search: string, type: string) {
  const params = new URLSearchParams({
    page: page.toString(),
    limit: PAGE_SIZE.toString(),
    search,
    type: type === 'all' ? '' : type,
  });
  const response = await fetch(`/api/admin/music?${params}`);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || 'Erro ao carregar músicas');
  return {
    songs: (body?.songs ?? []) as AdminSong[],
    totalCount: Number(body?.pagination?.totalCount ?? 0),
    totalPages: Number(body?.pagination?.totalPages ?? 0),
  };
}

const EMPTY = { key: '', songs: [] as AdminSong[], page: 0, totalCount: 0, totalPages: 0 };

/** Lista de músicas com carregamento incremental. Uma resposta antiga nunca substitui uma mais recente. */
export function useAdminSongs(search: string, type: string) {
  const key = JSON.stringify([search, type]);
  const [list, setList] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (page: number) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchSongsPage(page, search, type);
      if (id !== requestId.current) return;
      setList(previous => ({
        ...result,
        key,
        page,
        songs: page === 1 ? result.songs : [...previous.songs, ...result.songs],
      }));
    } catch (err) {
      if (id === requestId.current) setError(err instanceof Error ? err.message : 'Erro ao carregar músicas');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [key, search, type]);

  useEffect(() => {
    void load(1);
  }, [load]);

  const current = list.key === key;
  const hasMore = current && list.page < list.totalPages;
  const nextPage = list.page + 1;

  // Carrega a página seguinte quando o fim da lista se aproxima do ecrã.
  const [sentinel, setSentinel] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!sentinel || !hasMore || loading || error) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        void load(nextPage);
      }
    }, { rootMargin: '100px', threshold: 0.1 });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sentinel, hasMore, loading, error, load, nextPage]);

  return {
    songs: list.songs,
    totalCount: list.totalCount,
    hasMore,
    loading,
    error,
    sentinelRef: setSentinel,
    refresh: () => load(1),
    retry: () => load(current && list.page > 0 ? nextPage : 1),
  };
}
