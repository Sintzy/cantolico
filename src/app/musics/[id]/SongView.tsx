"use client";

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Church, Download, FileText, History, Pencil, X } from 'lucide-react';

import AddToPlaylistButton from '@/components/AddToPlaylistButton';
import { SongSheet } from '@/components/music/SongSheet';
import SongExportModal from '@/components/SongExportModal';
import StarButton from '@/components/StarButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/useClerkSession';
import { getLiturgicalMomentLabel } from '@/lib/constants';
import type { PublicSong, PublicSongFile } from '@/lib/data/songs';
import { detectKey, transposeSource } from '@/lib/music';
import { trackEvent } from '@/lib/umami';
import { SongFiles, SongLinks } from './SongMedia';
import { ControlsCard, DiagramsCard, MAX_TRANSPOSE_SEMITONES, SongInfo, type SongControls } from './SongSidebar';
import { SectionTitle } from './titles';
import { useMassContext, type MassLink } from './useMassContext';
import { useStageSettings } from './useStageSettings';

const ScrollToTopButton = dynamic(() => import('@/components/ScrollToTopButton'), { ssr: false });

const clamp = (value: number) =>
  Number.isInteger(value) ? Math.max(-MAX_TRANSPOSE_SEMITONES, Math.min(MAX_TRANSPOSE_SEMITONES, value)) : 0;

interface SongViewProps {
  song: PublicSong;
  files: PublicSongFile[];
  filesUnavailable: boolean;
}

export default function SongView({ song, files, filesUnavailable }: SongViewProps) {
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
    openPdf: () => {
      trackEvent('song_pdf_opened', {});
      setExportOpen(true);
    },
    stage,
  };

  const original = files.find(file => file.fileType === 'PDF');
  const role = session?.user?.role;
  const canPublish = role === 'ADMIN' || role === 'REVIEWER';
  const massHref = (link: MassLink) => `/musics/${link.slug}?massId=${massId}`;

  const actions = (compact: boolean) => {
    const label = (text: string) => <span className={compact ? 'sr-only' : ''}>{text}</span>;
    const props = compact
      ? { variant: 'ghost' as const, className: 'min-h-11 min-w-11 text-stone-700' }
      : { variant: 'outline' as const, size: 'sm' as const, className: 'gap-1.5' };
    return (
      <>
        <StarButton songId={song.id} />
        <AddToPlaylistButton songId={song.id} />
        {!isScore && (
          <Button {...props} onClick={controls.openPdf}>
            <FileText className="h-4 w-4" aria-hidden="true" /> {label('PDF')}
          </Button>
        )}
        {original && (
          <Button asChild {...props}>
            <a href={original.signedUrl} target="_blank" rel="noopener noreferrer">
              <Download className="h-4 w-4" aria-hidden="true" /> {label('Original')}
            </a>
          </Button>
        )}
        {session?.user && (
          <>
            <Button asChild {...props}>
              <Link href={`/studio/songs/${song.id}`} prefetch={false}>
                <Pencil className="h-4 w-4" aria-hidden="true" /> {label(canPublish ? 'Editar' : 'Sugerir alteração')}
              </Link>
            </Button>
            <Button asChild {...props}>
              <Link href={`/studio/songs/${song.id}/history`} prefetch={false}>
                <History className="h-4 w-4" aria-hidden="true" /> {label('Histórico')}
              </Link>
            </Button>
          </>
        )}
      </>
    );
  };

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
            <div className="hidden sm:flex items-center gap-2">{actions(false)}</div>
          </div>
          <div className="flex items-center gap-3 mb-3">
            <span className="text-rose-700 text-sm" aria-hidden="true">✝</span>
            <span className="h-px w-6 bg-stone-300" />
            <span className="text-xs font-medium tracking-[0.18em] text-stone-500 uppercase">Cântico</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl md:text-5xl text-stone-900 leading-tight mb-4">{song.title}</h1>
          <div className="flex flex-wrap gap-1.5">
            {song.moments.map(moment => (
              <Badge key={moment} className="bg-stone-100 text-stone-600 font-medium px-2.5 py-0.5 text-xs">
                {getLiturgicalMomentLabel(moment)}
              </Badge>
            ))}
          </div>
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
        {actions(true)}
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 md:px-8 py-6 pb-28 sm:pb-8">
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
          <aside className="space-y-5 lg:w-80 lg:shrink-0 order-1 lg:order-none">
            {!isScore && source && <ControlsCard controls={controls} />}
            <div className="hidden lg:block space-y-5">
              <SongInfo song={song} />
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
              {!isScore && source && <DiagramsCard source={transposed} />}
              <SongInfo song={song} />
            </div>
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
