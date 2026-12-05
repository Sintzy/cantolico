'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Radio } from 'lucide-react';
import { SongSheet } from '@/components/music/SongSheet';
import { SongStrip } from '@/components/music/SongStrip';
import { SCALES, useStageSettings } from '@/components/music/useStageSettings';
import type { FollowedSong } from '@/lib/data/mass-live';

/** Seconds, not instants: a whole assembly asks this often. */
const POLL_MS = 4000;

interface Props {
  token: string;
  name: string;
  songs: FollowedSong[];
  initialItemId: string | null;
}

const size = 'flex h-11 w-11 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 active:bg-stone-100 disabled:opacity-35';

export default function FollowClient({ token, name, songs, initialItemId }: Props) {
  const router = useRouter();
  const stage = useStageSettings();
  const [liveId, setLiveId] = useState(initialItemId);
  /** The song picked by hand; null while following the leader. */
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [state, setState] = useState<'live' | 'offline' | 'ended'>('live');
  const known = useRef(songs);
  known.current = songs;
  const refreshedFor = useRef<string | null>(null);

  const { setKeepAwake, canKeepAwake } = stage;
  useEffect(() => { if (canKeepAwake) setKeepAwake(true); }, [canKeepAwake, setKeepAwake]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      clearTimeout(timer);
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const response = await fetch(`/api/live/${token}`);
        if (response.status === 404) setState('ended');
        else if (!response.ok) setState('offline');
        else {
          const { itemId } = await response.json();
          setState('live');
          setLiveId(itemId);
          // A song added during the celebration: fetch the list again, once.
          if (itemId && refreshedFor.current !== itemId && !known.current.some(song => song.id === itemId)) {
            refreshedFor.current = itemId;
            router.refresh();
          }
        }
      } catch {
        setState('offline');
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    // A phone back from the pocket catches up at once.
    document.addEventListener('visibilitychange', poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [token, router]);

  const found = songs.findIndex(song => song.id === (pickedId ?? liveId));
  const index = Math.max(found, 0);
  const song = songs[index];
  const following = pickedId === null;

  // Another song: start it from the top, with the order in view.
  const shownId = song?.id;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo({ top: 0 });
  }, [shownId]);

  if (state === 'ended') {
    return (
      <main className="mx-auto min-h-[60vh] max-w-xl px-5 py-20 text-center">
        <h1 className="font-display text-3xl text-stone-900">A celebração terminou</h1>
        <p className="mt-3 text-stone-500">O acompanhamento foi desligado. Obrigado por cantares connosco.</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-white pb-28">
      <header className="mx-auto flex max-w-2xl items-center gap-3 px-5 pb-3 pt-6">
        <div className="min-w-0 flex-1">
          <p role="status" className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-stone-500">
            <span className={`h-2 w-2 shrink-0 rounded-full ${state === 'live' ? 'animate-pulse bg-rose-700' : 'bg-amber-500'}`} aria-hidden="true" />
            {state === 'live' ? 'Ao vivo' : 'Sem ligação. A tentar…'}
          </p>
          <p className="truncate font-display text-lg text-stone-900">{name}</p>
        </div>
        <button type="button" className={size} aria-label="Letra mais pequena" onClick={() => stage.step(-1)} disabled={stage.scale === SCALES[0]}><Minus className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={size} aria-label="Letra maior" onClick={() => stage.step(1)} disabled={stage.scale === SCALES[SCALES.length - 1]}><Plus className="h-4 w-4" aria-hidden="true" /></button>
      </header>

      {song ? (
        <>
          <div className="border-t border-stone-100">
            <SongStrip songs={songs} index={index} onGo={position => setPickedId(songs[position].id === liveId ? null : songs[position].id)} />
          </div>
          <main className="mx-auto max-w-2xl px-5">
            <h1 className="pt-7 font-display text-3xl leading-tight text-stone-900">{song.title}</h1>
            {song.section && <p className="mt-1 text-sm text-stone-500"><span className="text-rose-700" aria-hidden="true">✝</span> {song.section}</p>}
            <div className="mt-6" style={{ fontSize: `${stage.scale * 1.15}rem` }}>
              {song.source.trim()
                ? <SongSheet source={song.source} showChords={false} />
                : <p className="text-base text-stone-500">Este cântico não tem letra escrita.</p>}
            </div>
          </main>
        </>
      ) : (
        <p className="px-5 py-20 text-center text-stone-500">Ainda não há cânticos nesta celebração.</p>
      )}

      {!following && (
        <div className="fixed inset-x-0 bottom-0 flex justify-center px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setPickedId(null)} className="flex min-h-12 items-center gap-2 rounded-full bg-rose-700 px-5 text-sm font-medium text-white shadow-lg active:bg-rose-800">
            <Radio className="h-4 w-4" aria-hidden="true" />Voltar ao cântico atual
          </button>
        </div>
      )}
    </div>
  );
}
