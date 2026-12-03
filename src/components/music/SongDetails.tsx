"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Instrument, InstrumentLabels, LiturgicalMoment, SongType, SongTypeLabels, getLiturgicalMomentLabel,
} from "@/lib/constants";
import { parseTagInput, type SongFormValue } from "./song-form";

export function Card({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <div id={id} className="scroll-mt-24 space-y-3 rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-stone-500">
        <span className="border-b border-stone-200 pb-1">{title}</span>
      </h2>
      {children}
    </div>
  );
}

const chip = "min-h-9 rounded-full border px-3 text-xs font-medium transition-colors";
const chipOff = "border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:bg-stone-50";
const chipOn = "border-stone-900 bg-stone-900 text-white";

interface SongDetailsProps {
  value: SongFormValue;
  onChange: (patch: Partial<SongFormValue>) => void;
  /** The type of an existing submission cannot be changed. */
  lockType?: boolean;
  children?: React.ReactNode;
}

/** Everything about a song except its title and text. */
export function SongDetails({ value, onChange, lockType, children }: SongDetailsProps) {
  const [tagInput, setTagInput] = useState("");
  const strings = value.instrument === Instrument.GUITARRA || value.instrument === Instrument.OUTRO;

  const addTags = () => {
    const added = parseTagInput(tagInput).filter(tag => !value.tags.includes(tag));
    if (added.length) onChange({ tags: [...value.tags, ...added] });
    setTagInput("");
  };

  const toggleMoment = (moment: string) => onChange({
    moments: value.moments.includes(moment)
      ? value.moments.filter(item => item !== moment)
      : [...value.moments, moment],
  });

  return (
    <>
      <Card title="Música">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1" role="group" aria-label="Tipo de música">
          {Object.values(SongType).map(type => (
            <button
              key={type}
              type="button"
              aria-pressed={value.type === type}
              disabled={lockType}
              onClick={() => onChange({ type })}
              className="min-h-10 rounded-md text-sm font-medium text-stone-600 transition-colors aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm dark:aria-pressed:bg-stone-700 dark:aria-pressed:text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {SongTypeLabels[type]}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="song-instrument">Instrumento principal</Label>
          <Select value={value.instrument || undefined} onValueChange={instrument => onChange({ instrument: instrument as Instrument })}>
            <SelectTrigger id="song-instrument" className="h-11 w-full"><SelectValue placeholder="Escolher instrumento" /></SelectTrigger>
            <SelectContent>
              {Object.values(Instrument).map(instrument => (
                <SelectItem key={instrument} value={instrument}>{InstrumentLabels[instrument]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {strings && (
          <div className="space-y-1.5">
            <Label htmlFor="song-capo">Capo</Label>
            <Select value={String(value.capo)} onValueChange={capo => onChange({ capo: Number(capo) })}>
              <SelectTrigger id="song-capo" className="h-11 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Sem capo</SelectItem>
                {Array.from({ length: 12 }, (_, index) => index + 1).map(fret => (
                  <SelectItem key={fret} value={String(fret)}>{fret}ª casa</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </Card>

      <Card id="song-moments" title={`Momentos litúrgicos (${value.moments.length})`}>
        <div className="flex flex-wrap gap-1.5">
          {Object.values(LiturgicalMoment).map(moment => {
            const selected = value.moments.includes(moment);
            return (
              <button key={moment} type="button" aria-pressed={selected} onClick={() => toggleMoment(moment)} className={`${chip} ${selected ? chipOn : chipOff}`}>
                {getLiturgicalMomentLabel(moment)}
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="Tags">
        <Input
          id="song-tag"
          aria-label="Nova tag"
          value={tagInput}
          placeholder="Escreve e carrega em Enter"
          className="h-11"
          onChange={event => setTagInput(event.target.value)}
          onBlur={addTags}
          onKeyDown={event => {
            if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addTags(); }
          }}
        />
        {value.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {value.tags.map(tag => (
              <li key={tag}>
                <button type="button" onClick={() => onChange({ tags: value.tags.filter(item => item !== tag) })} aria-label={`Remover tag ${tag}`} className={`${chip} inline-flex items-center gap-1 border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100`}>
                  #{tag} <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Ligações">
        <div className="space-y-1.5">
          <Label htmlFor="song-youtube">YouTube</Label>
          <Input id="song-youtube" type="url" inputMode="url" className="h-11" value={value.youtubeLink} placeholder="https://youtu.be/…" onChange={event => onChange({ youtubeLink: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="song-spotify">Spotify</Label>
          <Input id="song-spotify" type="url" inputMode="url" className="h-11" value={value.spotifyLink} placeholder="https://open.spotify.com/…" onChange={event => onChange({ spotifyLink: event.target.value })} />
        </div>
        {value.title.trim() && (
          <a href={`https://www.google.com/search?q=${encodeURIComponent(value.title)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 text-sm text-stone-600 hover:text-stone-900">
            <Search className="h-3.5 w-3.5" aria-hidden="true" /> Pesquisar o título no Google
          </a>
        )}
      </Card>
      {children}
    </>
  );
}
