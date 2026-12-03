"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Headphones, ListMusic, Minus, Pause, Play, Plus, Radio, SlidersHorizontal, X } from "lucide-react";

import { detectKey, formatKeyLabel, transposeSource } from "@/lib/music";
import { spotifyEmbed, youtubeId } from "@/lib/media-links";
import { MAX_BPM, MIN_BPM } from "@/lib/tempo";
import { SongSheet } from "./SongSheet";
import { SPEEDS, useAutoScroll } from "./useAutoScroll";
import { useFitToScreen } from "./useFitToScreen";
import { METERS, useMetronome } from "./useMetronome";
import { useStageSettings } from "./useStageSettings";

export interface PerformanceSong {
  /** Unique within the list. */
  id: string;
  /** The song itself, which keeps its tempo from one list to another. */
  songId?: string;
  title: string;
  source: string;
  /** The moment of the Mass, for example. */
  section?: string;
  note?: string | null;
  /** Semitones already chosen for this list. */
  transpose?: number;
  youtubeLink?: string | null;
  spotifyLink?: string | null;
}

export type PerformanceKind = "rehearse" | "celebrate";

interface PerformanceModeProps {
  kind: PerformanceKind;
  title: string;
  songs: PerformanceSong[];
  onClose: () => void;
  /** Keeps a key chosen here. Without it keys are only tried out. */
  onSaveTranspose?: (songId: string, transpose: number) => Promise<boolean>;
}

const MAX = 11;
const round = "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 active:bg-stone-100 disabled:opacity-35";
/** Narrower on phones, so the whole bar fits. */
const bar = `${round} max-sm:!w-11`;
const toggle = "min-h-12 rounded-xl border border-stone-200 bg-white px-4 text-sm font-medium text-stone-700 aria-pressed:border-rose-700 aria-pressed:bg-rose-50";
const label = "text-xs font-semibold uppercase tracking-widest text-stone-500";

function Stepper({ name, value, onStep, min, max }: { name: string; value: React.ReactNode; onStep: (direction: -1 | 1) => void; min?: boolean; max?: boolean }) {
  return (
    <div role="group" aria-label={name} className="flex items-center justify-between gap-3">
      <span className={label}>{name}</span>
      <span className="flex items-center gap-2">
        <button type="button" className={round} aria-label={`${name}: menos`} onClick={() => onStep(-1)} disabled={min}><Minus className="h-5 w-5" aria-hidden="true" /></button>
        <span className="min-w-24 text-center text-sm font-semibold tabular-nums text-stone-900">{value}</span>
        <button type="button" className={round} aria-label={`${name}: mais`} onClick={() => onStep(1)} disabled={max}><Plus className="h-5 w-5" aria-hidden="true" /></button>
      </span>
    </div>
  );
}

/** The recording of a song, for rehearsals. */
function Recording({ song }: { song: PerformanceSong }) {
  const video = youtubeId(song.youtubeLink ?? "");
  const spotify = video ? null : spotifyEmbed(song.spotifyLink ?? "");
  if (video) {
    return (
      <div className="aspect-video overflow-hidden rounded-xl border border-stone-200">
        <iframe src={`https://www.youtube-nocookie.com/embed/${video}`} title={`${song.title} no YouTube`} className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
      </div>
    );
  }
  if (spotify) return <iframe src={spotify} title={`${song.title} no Spotify`} className="h-[152px] w-full rounded-xl" allow="autoplay; encrypted-media" />;
  return <p className="rounded-xl border border-dashed border-stone-300 p-4 text-sm text-stone-500">Este cântico não tem gravação no YouTube ou Spotify.</p>;
}

/**
 * A list of songs full screen, for playing them: big lyrics and chords,
 * auto-scroll, key and capo, one touch to the next song. "rehearse" adds the
 * recordings; "celebrate" stays silent. Nothing changes unless a key is saved.
 */
export function PerformanceMode({ kind, title, songs, onClose, onSaveTranspose }: PerformanceModeProps) {
  const [index, setIndex] = useState(0);
  const [panel, setPanel] = useState<"list" | "tools" | "tempo" | "listen" | null>(null);
  const [shifts, setShifts] = useState<Record<string, number>>({});
  const [capos, setCapos] = useState<Record<string, number>>({});
  const [showChords, setShowChords] = useState(true);
  const [saving, setSaving] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const song = songs[Math.min(index, songs.length - 1)];
  const scroll = useAutoScroll(scroller, song.id);
  const stage = useStageSettings();
  const { canKeepAwake, setKeepAwake } = stage;
  // A celebration starts silent: the beat is only seen until sound is asked for.
  const metronome = useMetronome(song.songId ?? song.id, { sound: kind === "rehearse" });

  // The screen must not go dark in the middle of a song.
  useEffect(() => { if (canKeepAwake) setKeepAwake(true); }, [canKeepAwake, setKeepAwake]);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [song.id]);

  const saved = song.transpose ?? 0;
  const shift = shifts[song.id] ?? 0;
  const capo = capos[song.id] ?? 0;
  const sounding = formatKeyLabel(detectKey(transposeSource(song.source, saved + shift)));
  // With a capo the chords shown are the shapes played, a capo's worth lower.
  const shown = saved + shift - capo;
  useFitToScreen(scroller, content, tail, stage.scale * 1.15, `${song.id} ${shown} ${showChords}`);

  const go = (next: number) => {
    if (next < 0 || next >= songs.length) return;
    setIndex(next);
    setPanel(current => (current === "listen" ? current : null));
  };
  const open = (next: typeof panel) => setPanel(current => (current === next ? null : next));

  const saveKey = async () => {
    if (!onSaveTranspose) return;
    setSaving(true);
    if (await onSaveTranspose(song.id, saved + shift)) setShifts(current => ({ ...current, [song.id]: 0 }));
    setSaving(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if ((event.target as HTMLElement).closest("button, input, select, a")) return;
    if (event.key === "ArrowRight") go(index + 1);
    else if (event.key === "ArrowLeft") go(index - 1);
    else if (event.key === " ") scroll.setPlaying(value => !value);
    else return;
    event.preventDefault();
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    scroll.held.current = false;
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 80 && Math.abs(dx) > 2 * Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
  };

  const heading = kind === "celebrate" ? "Modo celebração" : "Ensaio";

  return (
    <Dialog.Root open onOpenChange={value => { if (!value) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          onOpenAutoFocus={event => { event.preventDefault(); scroller.current?.focus(); }}
          className="fixed inset-0 z-[80] flex h-dvh flex-col bg-white outline-none"
        >
          <header className="flex items-center gap-3 border-b border-stone-200 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <Dialog.Close className={round} aria-label={`Sair do ${heading.toLowerCase()}`}><X className="h-5 w-5" aria-hidden="true" /></Dialog.Close>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium uppercase tracking-widest text-stone-500">
                <span className="text-rose-700" aria-hidden="true">✝</span> {song.section || heading} · {index + 1} de {songs.length}
              </p>
              <Dialog.Title className="line-clamp-2 font-display text-lg leading-tight text-stone-900 sm:line-clamp-1 sm:text-2xl">{song.title}</Dialog.Title>
              <p className="sr-only">{heading}: {title}</p>
            </div>
            <span className="shrink-0 text-right text-xs text-stone-500">
              <span className="block text-sm font-semibold text-stone-900">{sounding}</span>
              {capo > 0 && <span className="block">capo {capo}ª</span>}
            </span>
            <button
              type="button"
              aria-label={`Metrónomo, ${metronome.bpm} batidas por minuto${metronome.running ? ", a tocar" : ""}`}
              aria-expanded={panel === "tempo"}
              onClick={() => open("tempo")}
              className={`${round} flex-col !gap-0 text-xs font-semibold leading-tight tabular-nums aria-expanded:border-rose-700 ${metronome.running && metronome.beat === 0 ? "!border-rose-700 !bg-rose-700 !text-white" : metronome.running && metronome.beat > 0 && "!bg-rose-50"}`}
            >
              <span aria-hidden="true" className="text-base leading-none">♩</span>{metronome.bpm}
            </button>
            {kind === "rehearse" && <button type="button" className={`${round} aria-expanded:border-rose-700 aria-expanded:bg-rose-50`} aria-label="Ouvir a gravação" aria-expanded={panel === "listen"} onClick={() => open("listen")}><Headphones className="h-5 w-5" aria-hidden="true" /></button>}
          </header>

          <div className="relative flex min-h-0 flex-1 flex-col">
            {panel === "listen" && <div className="mx-auto w-full max-w-xl border-b border-stone-200 p-3"><Recording key={song.id} song={song} /></div>}

            <div
              ref={scroller}
              tabIndex={0}
              aria-label="Letra e acordes. Toca para começar ou parar a deslocação."
              onClick={() => { if (panel && panel !== "listen") setPanel(null); else scroll.setPlaying(value => !value); }}
              onTouchStart={event => { scroll.held.current = true; touch.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; }}
              onTouchEnd={onTouchEnd}
              onTouchCancel={() => { scroll.held.current = false; touch.current = null; }}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 outline-none sm:px-10"
            >
              <div ref={content} className="mx-auto">
                {song.note && <p className="mb-4 rounded-xl bg-stone-50 p-3 text-sm italic text-stone-600">{song.note}</p>}
                {song.source.trim()
                  ? <SongSheet source={song.source} transpose={shown} showChords={showChords} />
                  : <p className="py-16 text-center text-base text-stone-500">Este cântico não tem letra escrita.</p>}
                {songs[index + 1] ? (
                  <button type="button" onClick={event => { event.stopPropagation(); go(index + 1); }} className="mt-10 flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-stone-200 px-4 text-left text-base">
                    <span className="min-w-0"><span className={`block ${label}`}>A seguir</span><span className="block truncate font-medium text-stone-900">{songs[index + 1].title}</span></span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
                  </button>
                ) : <p className="mt-10 text-center text-sm text-stone-500">Fim da lista.</p>}
              </div>
              {/* Room to scroll the last lines up to eye level. */}
              <div ref={tail} className="h-[30vh]" />
            </div>

            {panel === "list" && (
              <nav aria-label="Cânticos" className="absolute inset-x-0 bottom-0 max-h-full overflow-y-auto border-t border-stone-200 bg-white p-2 shadow-xl sm:left-auto sm:top-0 sm:w-96 sm:border-l sm:border-t-0">
                <ol>
                  {songs.map((item, position) => (
                    <li key={item.id}>
                      <button type="button" aria-current={position === index} onClick={() => go(position)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left aria-[current=true]:bg-rose-50">
                        <span className="w-6 shrink-0 text-center font-mono text-sm text-stone-500">{position + 1}</span>
                        <span className="min-w-0">
                          {item.section && <span className={`block ${label}`}>{item.section}</span>}
                          <span className="block truncate text-base font-medium text-stone-900">{item.title}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </nav>
            )}

            {panel === "tempo" && (
              <div role="group" aria-label="Metrónomo" className="absolute inset-x-0 bottom-0 max-h-full space-y-3 overflow-y-auto border-t border-stone-200 bg-white p-4 shadow-xl sm:left-auto sm:w-96 sm:rounded-tl-2xl sm:border-l">
                <div aria-hidden="true" className="flex h-8 items-center justify-center gap-3">
                  {Array.from({ length: metronome.meter }, (_, position) => (
                    <span key={position} className={`rounded-full ${position === 0 ? "h-5 w-5" : "h-4 w-4"} ${metronome.beat === position ? "bg-rose-700" : "bg-stone-200"}`} />
                  ))}
                </div>
                <Stepper name="Tempo" value={`${metronome.bpm} bpm`} min={metronome.bpm <= MIN_BPM} max={metronome.bpm >= MAX_BPM} onStep={direction => metronome.setBpm(metronome.bpm + direction * 2)} />
                <input type="range" aria-label="Tempo em batidas por minuto" min={MIN_BPM} max={MAX_BPM} value={metronome.bpm} onChange={event => metronome.setBpm(Number(event.target.value))} className="my-2 h-2 w-full rounded-full !bg-stone-200 accent-rose-700" />
                <div role="group" aria-label="Tempos por compasso" className="flex items-center justify-between gap-3">
                  <span className={label}>Compasso</span>
                  <span className="flex gap-1.5">
                    {METERS.map(value => <button key={value} type="button" className={`${toggle} !px-0 w-12`} aria-pressed={metronome.meter === value} onClick={() => metronome.setMeter(value)}>{value}</button>)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className={toggle} onPointerDown={metronome.tapTempo} onKeyDown={event => { if ((event.key === "Enter" || event.key === " ") && !event.repeat) metronome.tapTempo(); }}>Bater o tempo</button>
                  <button type="button" className={toggle} aria-pressed={metronome.sound} onClick={() => metronome.setSound(!metronome.sound)}>{metronome.sound ? "Com som" : "Sem som"}</button>
                </div>
                <button type="button" onClick={metronome.toggle} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-stone-900 text-base font-medium text-white active:bg-rose-800">
                  {metronome.running ? <Pause className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5" aria-hidden="true" />}
                  {metronome.running ? "Parar" : "Começar"}
                </button>
              </div>
            )}

            {panel === "tools" && (
              <div role="group" aria-label="Ajustes" className="absolute inset-x-0 bottom-0 max-h-full space-y-3 overflow-y-auto border-t border-stone-200 bg-white p-4 shadow-xl sm:left-auto sm:w-96 sm:rounded-tl-2xl sm:border-l">
                <Stepper name="Tom" value={sounding} min={saved + shift <= -MAX} max={saved + shift >= MAX} onStep={direction => setShifts(current => ({ ...current, [song.id]: shift + direction }))} />
                {shift !== 0 && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className={toggle} onClick={() => setShifts(current => ({ ...current, [song.id]: 0 }))}>Repor</button>
                    {onSaveTranspose && <button type="button" disabled={saving} onClick={saveKey} className="min-h-12 rounded-xl bg-stone-900 px-4 text-sm font-medium text-white disabled:opacity-50">{saving ? "A guardar…" : "Guardar tom nesta missa"}</button>}
                  </div>
                )}
                <Stepper name="Capo" value={capo ? `${capo}ª casa` : "Sem capo"} min={capo <= 0} max={capo >= 7} onStep={direction => setCapos(current => ({ ...current, [song.id]: capo + direction }))} />
                <Stepper name="Texto" value={`${Math.round(stage.scale * 100)}%`} onStep={stage.step} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={toggle} aria-pressed={showChords} onClick={() => setShowChords(value => !value)}>Mostrar acordes</button>
                  {stage.canKeepAwake && <button type="button" className={toggle} aria-pressed={stage.keepAwake} onClick={() => stage.setKeepAwake(!stage.keepAwake)}>Ecrã sempre ligado</button>}
                </div>
              </div>
            )}
          </div>

          <footer className="flex items-center justify-between gap-1 border-t border-stone-200 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:justify-center sm:gap-3">
            <button type="button" className={bar} aria-label="Lista de cânticos" aria-expanded={panel === "list"} onClick={() => open("list")}><ListMusic className="h-5 w-5" aria-hidden="true" /></button>
            <button type="button" className={bar} aria-label="Cântico anterior" onClick={() => go(index - 1)} disabled={index === 0}><ChevronLeft className="h-6 w-6" aria-hidden="true" /></button>
            <div role="group" aria-label="Deslocação automática" className="flex items-center gap-1 rounded-2xl bg-stone-100 p-1">
              <button type="button" className={`${round} !h-11 !w-9 sm:!w-11`} aria-label="Mais devagar" onClick={() => scroll.step(-1)} disabled={scroll.speed === 0}><Minus className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" aria-label={scroll.playing ? "Parar a deslocação" : "Começar a deslocação"} onClick={() => { setPanel(current => (current === "listen" ? current : null)); scroll.setPlaying(!scroll.playing); }} className="flex h-14 w-14 flex-col sm:w-20 items-center justify-center rounded-xl bg-rose-700 text-white active:bg-rose-800">
                {scroll.playing ? <Pause className="h-6 w-6" aria-hidden="true" /> : <Play className="h-6 w-6" aria-hidden="true" />}
                <span className="text-[10px] tabular-nums">vel. {scroll.speed + 1}/{SPEEDS.length}</span>
              </button>
              <button type="button" className={`${round} !h-11 !w-9 sm:!w-11`} aria-label="Mais depressa" onClick={() => scroll.step(1)} disabled={scroll.speed === SPEEDS.length - 1}><Plus className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            <button type="button" className={bar} aria-label="Cântico seguinte" onClick={() => go(index + 1)} disabled={index >= songs.length - 1}><ChevronRight className="h-6 w-6" aria-hidden="true" /></button>
            <button type="button" className={bar} aria-label="Tom, capo e texto" aria-expanded={panel === "tools"} onClick={() => open("tools")}><SlidersHorizontal className="h-5 w-5" aria-hidden="true" /></button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const entry = "min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium";

/**
 * The two ways into a list of songs. Celebration mode is made for a tablet or
 * phone on the music stand, so it is only offered on touch screens.
 */
export function PerformanceButtons(props: Omit<PerformanceModeProps, "kind" | "onClose">) {
  const [kind, setKind] = useState<PerformanceKind | null>(null);
  if (!props.songs.length) return null;
  return (
    <>
      <button type="button" onClick={() => setKind("celebrate")} className={`${entry} hidden bg-rose-700 text-white active:bg-rose-800 [@media(pointer:coarse)]:inline-flex`}>
        <Radio className="h-4 w-4" aria-hidden="true" /> Modo celebração
      </button>
      <button type="button" onClick={() => setKind("rehearse")} className={`${entry} inline-flex border border-stone-200 bg-white text-stone-700 hover:bg-stone-50`}>
        <Headphones className="h-4 w-4" aria-hidden="true" /> Ensaiar
      </button>
      {kind && <PerformanceMode {...props} kind={kind} onClose={() => setKind(null)} />}
    </>
  );
}
