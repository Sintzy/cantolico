"use client";

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Church, X } from 'lucide-react';

import AddToPlaylistButton from '@/components/AddToPlaylistButton';
import { SongSheet } from '@/components/music/SongSheet';
import SongExportModal from '@/components/SongExportModal';
import StarButton from '@/components/StarButton';
import { Badge } from '@/components/ui/badge';
import type { ContributorView } from '@/components/Contributors';
import { useSession } from '@/hooks/useClerkSession';
import { getLiturgicalMomentLabel } from '@/lib/constants';
import type { PublicSong, PublicSongFile } from '@/lib/data/songs';
import type { RelatedSong } from '@/lib/related-songs';
import { detectKey, transposeSource } from '@/lib/music';
import { trackEvent } from '@/lib/umami';
import { SongFiles, SongLinks } from './SongMedia';
import { SongContributors, SongTools } from './SongTools';
import { ControlsCard, DiagramsCard, MAX_TRANSPOSE_SEMITONES, RelatedSongs, SongInfo, type SongControls } from './SongSidebar';
import { SectionTitle } from './titles';
import { useMassContext, type MassLink } from './useMassContext';
import { useStageSettings } from '@/components/music/useStageSettings';

const ScrollToTopButton = dynamic(() => import('@/components/ScrollToTopButton'), { ssr: false });

const clamp = (value: number) =>
  Number.isInteger(value) ? Math.max(-MAX_TRANSPOSE_SEMITONES, Math.min(MAX_TRANSPOSE_SEMITONES, value)) : 0;

interface SongViewProps {
  song: PublicSong;
  files: PublicSongFile[];
  filesUnavailable: boolean;
  contributors: ContributorView[];
  related: RelatedSong[];
}

export default function SongView({ song, files, filesUnavailable, contributors, related }: SongViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const massId = searchParams.get('massId');
  const urlTransposition = searchParams.get('t');
  const { data: session } = useSession();
  const stage = useStageSettings();
  const mass = useMassContext(massId, song.id);

  const [transposition, setTransposition] = useState(() => clamp(Number(urlTransposition ?? 0)));
  const [showChords, setShowChords] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);

  const source = song.currentVersion?.sourceText ?? '';
  const isScore = song.type === 'PARTITURA';
  const transposed = useMemo(() => transposeSource(source, transposition), [source, transposition]);
  const currentKey = useMemo(() => detectKey(transposed), [transposed]);

  useEffect(() => {
    trackEvent('song_page_view', { songId: song.id, songType: song.type });
  }, [song.id, song.type]);

  // A Mass can define the key for this song; an explicit ?t= wins.
  useEffect(() => {
    if (urlTransposition === null) setTransposition(clamp(mass.context?.transpose ?? 0));
  }, [mass.context, urlTransposition]);

  const transpose = (delta: -1 | 1) => {
    const next = clamp(transposition + delta);
    setTransposition(next);
    trackEvent('song_transposition_changed', { value: next });
    // Keep the key in the address so it survives reloads and can be shared.
    const params = new URLSearchParams(window.location.search);
    params.set('t', String(next));
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params}`);
  };

  const controls: SongControls = {
    transposition,
    transpose,
    currentKey,
    showChords,
    setShowChords: visible => {
      trackEvent('song_chords_visibility_changed', { visible });
      setShowChords(visible);
    },
    stage,
  };

  const role = session?.user?.role;
  const canPublish = role === 'ADMIN' || role === 'REVIEWER';
  const massHref = (link: MassLink) => `/musics/${link.slug}?massId=${massId}`;
  const openExport = () => {
    trackEvent('song_pdf_opened', {});
    setExportOpen(true);
  };

  const tools = <SongTools songId={song.id} canPublish={canPublish} onExport={!isScore && source ? openExport : undefined} />;
  // During a Mass the reader follows its songs; nothing else should pull them away.
  const seeAlso = !massId && <RelatedSongs songs={related} />;
  return (
    <div className="relative w-full min-h-screen bg-white">
      <header className="border-b border-stone-100 bg-white pt-20 pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8">
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? router.back() : router.push('/musics'))}
              className="flex min-h-11 items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar
            </button>
            <div className="hidden sm:flex items-center gap-2">
              <StarButton songId={song.id} />
              <AddToPlaylistButton songId={song.id} />
            </div>
          </div>
          <div className="flex items-center gap-3 mb-3">
            <span className="text-rose-700 text-sm" aria-hidden="true">✝</span>
            <span className="h-px w-6 bg-stone-300" />
            <span className="text-xs font-medium tracking-[0.18em] text-stone-500 uppercase">Cântico</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl md:text-5xl text-stone-900 leading-tight">{song.title}</h1>
          {song.author && <p className="mt-2 text-stone-500">{song.author}</p>}
          {song.moments.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {song.moments.map(moment => (
                <Badge key={moment} className="bg-stone-100 text-stone-600 font-medium px-2.5 py-0.5 text-xs">
                  {getLiturgicalMomentLabel(moment)}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </header>

      {massId && (mass.context || mass.failed) && (
        <nav aria-label="Modo missa" className="sticky top-16 z-40 border-b border-rose-100 bg-rose-50/95 backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8 py-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 text-sm text-rose-800">
              <Church className="h-4 w-4 shrink-0" aria-hidden="true" />
              {mass.failed ? (
                <span role="alert">Não foi possível carregar a missa.</span>
              ) : (
                <span className="truncate font-medium">
                  {mass.context?.name}
                  {mass.context?.momentLabel && <span className="hidden sm:inline font-normal"> · {mass.context.momentLabel}</span>}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {mass.context?.previous && (
                <Link href={massHref(mass.context.previous)} className="inline-flex min-h-11 items-center gap-1 rounded-md border border-rose-200 bg-white px-3 text-sm font-medium text-rose-700">
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Anterior
                </Link>
              )}
              {mass.context?.next && (
                <Link href={massHref(mass.context.next)} onClick={() => trackEvent('mass_next_song_clicked')} className="inline-flex min-h-11 items-center gap-1 rounded-md border border-rose-200 bg-white px-3 text-sm font-medium text-rose-700">
                  Próxima <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <button type="button" onClick={() => router.replace(`/musics/${song.slug}`, { scroll: false })} className="inline-flex h-11 w-11 items-center justify-center text-rose-700" aria-label="Sair do modo missa">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </nav>
      )}

      <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-stone-200 bg-white px-2 py-1 shadow-lg safe-area-pb sm:hidden">
        <StarButton songId={song.id} />
        <AddToPlaylistButton songId={song.id} />
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 md:px-8 py-6 pb-28 sm:pb-8">
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
          <aside className="space-y-5 lg:w-80 lg:shrink-0 order-1 lg:order-none">
            {!isScore && source && <ControlsCard controls={controls} />}
            <div className="hidden lg:block space-y-5">
              {tools}
              <SongInfo song={song} />
              {seeAlso}
              {!isScore && source && <DiagramsCard source={transposed} />}
            </div>
          </aside>

          <div className="flex-1 min-w-0 space-y-8 order-2 lg:order-none">
            {!isScore && source && (
              <section className="bg-white rounded-2xl p-4 sm:p-6 md:p-10 border border-stone-200">
                <div className="mb-6"><SectionTitle>Letra</SectionTitle></div>
                <div style={{ fontSize: `${stage.scale}rem` }}>
                  <SongSheet
                    source={source}
                    transpose={transposition}
                    showChords={showChords}
                    className={stage.scale <= 1 ? 'md:columns-2 md:gap-8 [&_.chord-section]:break-inside-avoid [&_p]:break-inside-avoid' : undefined}
                  />
                </div>
              </section>
            )}
            {filesUnavailable && (
              <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                Não foi possível carregar os ficheiros deste cântico. Recarrega a página para tentar novamente.
              </p>
            )}
            <SongLinks title={song.title} spotifyLink={song.currentVersion?.spotifyLink} youtubeLink={song.currentVersion?.youtubeLink} />
            <SongFiles files={files} />
            <div className="lg:hidden space-y-5">
              {seeAlso}
              {!isScore && source && <DiagramsCard source={transposed} />}
              <SongInfo song={song} />
              {tools}
            </div>
            <SongContributors people={contributors} />
          </div>
        </div>
        <ScrollToTopButton />
      </div>

      <SongExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        songTitle={song.title}
        songId={song.id}
        transposition={transposition}
        showChordsDefault={showChords}
      />
    </div>
  );
}
