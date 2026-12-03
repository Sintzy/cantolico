'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, Plus, Search } from 'lucide-react';

import { ErrorState } from '@/components/ErrorState';
import { SongMatch } from '@/components/SongMatch';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useSongSearch } from '@/hooks/useSongSearch';
import type { SongHit } from '@/lib/song-search';
import { trackEvent } from '@/lib/umami';

interface SongPickerDialogProps {
  open: boolean;
  title: string;
  /** Suggests and lifts songs of this liturgical moment. */
  moment?: string | null;
  /** Songs already in the list. */
  added?: ReadonlySet<string>;
  addingSongId: string | null;
  onClose: () => void;
  onSelect: (songId: string) => void;
}

/** Songs shown before anything is typed: those of the moment, or else the newest. */
function useSuggestions(open: boolean, moment: string | null | undefined, attempt: number) {
  const [answer, setAnswer] = useState<{ songs: SongHit[]; forMoment: boolean } | 'failed' | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setAnswer(null);
    const load = async (only: string | null) => {
      const params = new URLSearchParams({ q: '', limit: '30', ...(only ? { momento: only } : {}) });
      const response = await fetch(`/api/musics/search?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()).songs as SongHit[];
    };
    void (async () => {
      let songs = moment ? await load(moment) : [];
      const forMoment = songs.length > 0;
      if (!forMoment) songs = await load(null);
      if (!controller.signal.aborted) setAnswer({ songs, forMoment });
    })().catch(() => {
      if (!controller.signal.aborted) setAnswer('failed');
    });
    return () => controller.abort();
  }, [open, moment, attempt]);

  return answer;
}

export function SongPickerDialog({ open, title, moment, added, addingSongId, onClose, onSelect }: SongPickerDialogProps) {
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const typing = query.trim() !== '';
  const search = useSongSearch(query, { limit: 30, delayMs: 250, moment });
  const suggestions = useSuggestions(open, moment, attempt);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const loading = typing ? search.status === 'loading' : suggestions === null;
  const failed = typing ? search.status === 'error' : suggestions === 'failed';
  const songs = typing ? search.results : suggestions && suggestions !== 'failed' ? suggestions.songs : [];
  const heading = typing ? null : suggestions && suggestions !== 'failed' && suggestions.forMoment ? 'Para este momento' : 'Mais recentes';

  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="flex h-[min(36rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden rounded-2xl border-stone-200 bg-white p-0 sm:max-w-xl">
        <DialogTitle className="truncate px-4 pb-2 pr-12 pt-4 text-base font-semibold text-stone-900">{title}</DialogTitle>
        <DialogDescription className="sr-only">Procura por título, letra, autor ou tag e escolhe um cântico.</DialogDescription>
        <div className="relative border-b border-stone-200">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={event => setQuery(event.target.value)}
            onBlur={() => { if (typing) trackEvent('song_picker_search'); }}
            aria-label="Procurar cântico"
            placeholder="Título, letra, autor ou tag…"
            className="h-12 w-full bg-transparent pl-11 pr-4 text-base text-stone-900 outline-none placeholder:text-stone-400"
          />
        </div>
        <p className="sr-only" aria-live="polite">{loading ? 'A procurar…' : failed ? 'A pesquisa falhou' : `${songs.length} cânticos`}</p>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {loading ? (
            <p className="flex items-center justify-center gap-2 py-10 text-sm text-stone-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> A procurar…</p>
          ) : failed ? (
            <ErrorState title="Não foi possível carregar os cânticos" className="py-8" onRetry={() => (typing ? search.retry() : setAttempt(value => value + 1))} />
          ) : songs.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-500">Nenhum cântico encontrado.</p>
          ) : (
            <>
              {heading && <p className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-widest text-stone-500">{heading}</p>}
              <ul>
                {songs.map(song => {
                  const done = added?.has(song.id) ?? false;
                  const adding = addingSongId === song.id;
                  return (
                    <li key={song.id}>
                      <button type="button" onClick={() => onSelect(song.id)} disabled={done || addingSongId !== null} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-stone-100 disabled:opacity-55">
                        <span className="min-w-0 flex-1"><SongMatch song={song} /></span>
                        {adding ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-stone-500" aria-hidden="true" />
                          : done ? <Check className="h-4 w-4 shrink-0 text-stone-500" aria-label="Já está na lista" />
                          : <Plus className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
