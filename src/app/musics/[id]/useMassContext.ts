"use client";

import { useEffect, useState } from 'react';

import { getLiturgicalMomentLabel } from '@/lib/constants';

export interface MassLink {
  slug: string;
  title: string | null;
}

export interface MassContext {
  name: string | null;
  momentLabel: string | null;
  transpose: number;
  previous: MassLink | null;
  next: MassLink | null;
}

/** Where this song sits inside a Mass. Needs the viewer's session, so it loads in the browser. */
export function useMassContext(massId: string | null, songId: string) {
  const [context, setContext] = useState<MassContext | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setContext(null);
    setFailed(false);
    if (!massId) return;
    const controller = new AbortController();

    fetch(`/api/masses/${encodeURIComponent(massId)}`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then(mass => {
        const items: any[] = mass.items ?? [];
        const index = items.findIndex(item => item.song?.id === songId || item.songId === songId);
        const link = (item: any): MassLink | null =>
          item ? { slug: item.song?.slug || item.songId, title: item.song?.title ?? null } : null;
        const current = items[index];
        setContext({
          name: mass.name ?? null,
          momentLabel: current ? getLiturgicalMomentLabel(current.moment) : null,
          transpose: current?.transpose || 0,
          previous: index > 0 ? link(items[index - 1]) : null,
          next: index >= 0 ? link(items[index + 1]) : null,
        });
      })
      .catch(error => {
        if (error.name !== 'AbortError') setFailed(true);
      });

    return () => controller.abort();
  }, [massId, songId]);

  return { context, failed };
}
