"use client";

import { useEffect, useState } from "react";
import { Minus, Plus, X } from "lucide-react";

import { detectKey, formatKeyLabel, transposeSource } from "@/lib/music";
import { spotifyEmbed, youtubeId } from "@/lib/media-links";
import { SongSheet } from "./SongSheet";

interface RehearsalModeProps {
  open: boolean;
  onClose: () => void;
  title: string;
  source: string;
  youtubeLink?: string;
  spotifyLink?: string;
  mediaUrl?: string;
  /** Writes the chosen key into the song. Without it the key is only tried out. */
  onApplyKey?: (semitones: number) => void;
}

const MAX = 11;
const stepper = "flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-40";

/**
 * Play the recording next to the song and try other keys or a capo. Nothing
 * changes in the song unless "Usar este tom" is pressed.
 */
export function RehearsalMode({ open, onClose, title, source, youtubeLink = "", spotifyLink = "", mediaUrl = "", onApplyKey }: RehearsalModeProps) {
  const [semitones, setSemitones] = useState(0);
  const [capo, setCapo] = useState(0);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", close); };
  }, [open, onClose]);

  if (!open) return null;

  const video = youtubeId(youtubeLink);
  const spotify = video ? null : spotifyEmbed(spotifyLink);
  const audio = /^https?:\/\//i.test(mediaUrl) ? mediaUrl : null;
  const sounding = detectKey(transposeSource(source, semitones));
  // With a capo the chords shown are the shapes played, a capo's worth lower.
  const shown = semitones - capo;
  const shapes = capo ? detectKey(transposeSource(source, shown)) : null;

  return (
    <div role="dialog" aria-modal="true" aria-label={`Modo ensaio: ${title}`} className="fixed inset-0 z-[80] flex flex-col bg-white">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-stone-200 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500"><span className="text-rose-700" aria-hidden="true">✝</span> Modo ensaio</p>
          <p className="truncate font-display text-2xl text-stone-900">{title || "Sem título"}</p>
        </div>

        <div className="flex items-center gap-2" role="group" aria-label="Tom">
          <button type="button" className={stepper} aria-label="Descer meio tom" onClick={() => setSemitones(value => value - 1)} disabled={semitones <= -MAX}><Minus className="h-4 w-4" aria-hidden="true" /></button>
          <span className="w-28 text-center text-sm">
            <span className="block font-semibold text-stone-900">{formatKeyLabel(sounding)}</span>
            <span className="block text-xs tabular-nums text-stone-500">{semitones > 0 ? `+${semitones}` : semitones} meios tons</span>
          </span>
          <button type="button" className={stepper} aria-label="Subir meio tom" onClick={() => setSemitones(value => value + 1)} disabled={semitones >= MAX}><Plus className="h-4 w-4" aria-hidden="true" /></button>
        </div>

        <label className="flex items-center gap-2 text-sm text-stone-600">
          Capo
          <select value={capo} onChange={event => setCapo(Number(event.target.value))} className="h-10 rounded-lg border border-stone-200 bg-white px-2 text-stone-900">
            {Array.from({ length: 8 }, (_, fret) => <option key={fret} value={fret}>{fret ? `${fret}ª casa` : "Sem capo"}</option>)}
          </select>
        </label>

        <div className="flex items-center gap-2">
          {onApplyKey && semitones !== 0 && (
            <button type="button" onClick={() => { onApplyKey(semitones); setSemitones(0); }} className="inline-flex min-h-10 items-center rounded-lg bg-stone-900 px-4 text-sm font-medium text-white hover:bg-rose-700">
              Usar este tom
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Fechar modo ensaio" className={stepper}><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <aside className="space-y-4 border-b border-stone-200 p-4 sm:p-6 lg:border-b-0 lg:border-r">
          {video ? (
            <div className="aspect-video overflow-hidden rounded-xl border border-stone-200">
              <iframe src={`https://www.youtube-nocookie.com/embed/${video}`} title={`${title} no YouTube`} className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
            </div>
          ) : spotify ? (
            <iframe src={spotify} title={`${title} no Spotify`} className="h-[152px] w-full rounded-xl" allow="autoplay; encrypted-media" />
          ) : null}
          {audio && <audio controls src={audio} className="w-full" preload="none" />}
          {!video && !spotify && !audio && (
            <p className="rounded-xl border border-dashed border-stone-300 p-4 text-sm text-stone-500">Junta um link do YouTube ou Spotify ao cântico para o ouvir aqui enquanto ensaias.</p>
          )}
          {capo > 0 && (
            <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-600">
              Soa em <strong className="text-stone-900">{formatKeyLabel(sounding)}</strong>. Com capo na {capo}ª casa tocas as formas de <strong className="text-stone-900">{formatKeyLabel(shapes)}</strong>.
            </p>
          )}
        </aside>
        <div className="min-h-0 overflow-y-auto p-4 sm:p-8">
          <SongSheet source={source} transpose={shown} className="mx-auto max-w-3xl text-lg" />
        </div>
      </div>
    </div>
  );
}
