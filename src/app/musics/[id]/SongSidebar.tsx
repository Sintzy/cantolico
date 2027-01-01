"use client";

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { ChevronDown, Guitar, Music, Sun, SunDim } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { getInstrumentLabel } from '@/lib/constants';
import type { PublicSong } from '@/lib/data/songs';
import { formatKeyLabel } from '@/lib/music';
import type { RelatedSong } from '@/lib/related-songs';
import { trackEvent } from '@/lib/umami';
import type { useStageSettings } from '@/components/music/useStageSettings';
import { SidebarTitle } from './titles';

const ChordDiagrams = dynamic(() => import('@/components/ChordDiagrams'), { ssr: false });

export const MAX_TRANSPOSE_SEMITONES = 11;

export interface SongControls {
  transposition: number;
  transpose: (delta: -1 | 1) => void;
  currentKey: string | null;
  showChords: boolean;
  setShowChords: (visible: boolean) => void;
  stage: ReturnType<typeof useStageSettings>;
}

export function ControlsCard({ controls }: { controls: SongControls }) {
  const { transposition, transpose, currentKey, showChords, setShowChords, stage } = controls;
  return (
    <div className="bg-white rounded-xl border border-stone-200 p-5 flex flex-col gap-3">
      <SidebarTitle>Transpor Tom</SidebarTitle>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Descer meio tom" onClick={() => transpose(-1)} disabled={transposition <= -MAX_TRANSPOSE_SEMITONES}>−</Button>
        <output className="text-lg font-bold flex-1 text-center select-none" aria-label="Meios tons de transposição">
          {transposition >= 0 ? `+${transposition}` : transposition}
        </output>
        <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Subir meio tom" onClick={() => transpose(1)} disabled={transposition >= MAX_TRANSPOSE_SEMITONES}>+</Button>
      </div>
      <div className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-sm">
        <span className="font-medium text-stone-500">TOM</span>
        <span className="font-semibold text-stone-900">{formatKeyLabel(currentKey)}</span>
      </div>
      <Button variant="ghost" className="gap-2 w-full" aria-pressed={showChords} onClick={() => setShowChords(!showChords)}>
        <Guitar className="h-4 w-4" aria-hidden="true" />
        {showChords ? 'Ocultar acordes' : 'Mostrar acordes'}
      </Button>
      <div className="flex items-center gap-2" role="group" aria-label="Tamanho do texto">
        <Button variant="outline" className="h-11 flex-1" aria-label="Diminuir texto" onClick={() => stage.step(-1)}>A−</Button>
        <span className="w-14 text-center text-sm tabular-nums text-stone-600">{Math.round(stage.scale * 100)}%</span>
        <Button variant="outline" className="h-11 flex-1" aria-label="Aumentar texto" onClick={() => stage.step(1)}>A+</Button>
      </div>
      {stage.canKeepAwake && (
        <Button variant="outline" className="gap-2 w-full" aria-pressed={stage.keepAwake} onClick={() => stage.setKeepAwake(!stage.keepAwake)}>
          {stage.keepAwake ? <Sun className="h-4 w-4" aria-hidden="true" /> : <SunDim className="h-4 w-4" aria-hidden="true" />}
          {stage.keepAwake ? 'Ecrã sempre ligado' : 'Manter ecrã ligado'}
        </Button>
      )}
    </div>
  );
}

export function SongInfo({ song }: { song: PublicSong }) {
  return (
    <>
      <div className="bg-white rounded-xl border border-stone-200 p-5 space-y-3 text-sm text-stone-500">
        <SidebarTitle>Informações</SidebarTitle>
        <div className="flex items-center gap-2">
          <Music className="h-4 w-4" aria-hidden="true" />
          <span className="font-medium">Instrumento:</span> {getInstrumentLabel(song.mainInstrument)}
        </div>
        {!!song.capo && song.capo > 0 && (
          <div className="flex items-center gap-2">
            <Guitar className="h-4 w-4" aria-hidden="true" />
            <span className="font-medium">Capo:</span>
            <Badge className="bg-amber-100 text-amber-800 font-semibold">{song.capo}ª casa</Badge>
          </div>
        )}
      </div>
      {song.tags.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-200 p-5">
          <SidebarTitle>Tags</SidebarTitle>
          <div className="flex flex-wrap gap-2 mt-2">
            {song.tags.map(tag => (
              <Badge key={tag} className="bg-stone-100 text-stone-600 font-medium px-3 py-1 text-xs">{tag}</Badge>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export function RelatedSongs({ songs }: { songs: RelatedSong[] }) {
  if (!songs.length) return null;
  return (
    <nav aria-label="Ver também" className="bg-white rounded-xl border border-stone-200 p-5">
      <SidebarTitle>Ver também</SidebarTitle>
      <ul className="mt-2 divide-y divide-stone-100">
        {songs.map((song, index) => (
          <li key={song.id}>
            <Link
              href={`/musics/${song.slug}`}
              onClick={() => trackEvent('song_related_clicked', { songId: song.id, position: index + 1 })}
              className="group flex min-h-11 flex-col justify-center py-2"
            >
              <span className="text-sm font-medium text-stone-900 group-hover:text-rose-700">{song.title}</span>
              {song.author && <span className="text-xs text-stone-500">{song.author}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const INSTRUMENTS = { guitar: 'Guitarra', ukulele: 'Ukulele', piano: 'Piano' } as const;

/** Chord diagrams load their databases only once the reader asks for them. */
export function DiagramsCard({ source }: { source: string }) {
  const [instrument, setInstrument] = useState<keyof typeof INSTRUMENTS>('guitar');
  const [visible, setVisible] = useState(false);
  return (
    <div className="bg-white rounded-xl border border-stone-200 p-5 space-y-4">
      <SidebarTitle>Acordes (beta)</SidebarTitle>
      <p className="text-xs text-stone-500">Os diagramas podem conter imprecisões.</p>
      {!visible ? (
        <Button variant="outline" className="w-full" onClick={() => setVisible(true)}>Mostrar diagramas</Button>
      ) : (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="w-full justify-between" variant="outline">
                {INSTRUMENTS[instrument]} <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {(Object.keys(INSTRUMENTS) as Array<keyof typeof INSTRUMENTS>).map(key => (
                <DropdownMenuItem key={key} onClick={() => { trackEvent('song_diagram_instrument_changed', { instrument: key }); setInstrument(key); }}>
                  {INSTRUMENTS[key]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ChordDiagrams text={source} size={130} instrument={instrument} />
        </>
      )}
    </div>
  );
}
