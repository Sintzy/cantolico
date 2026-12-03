"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpToLine, Move, Trash2, X } from "lucide-react";

import {
  addChordAbove, insertChord, moveChord, parseChord, placementLines, removeChord, replaceChord, suggestChords, swapChord,
  type ChordRef, type PlacementLine,
} from "@/lib/music";

type Mode = "inline" | "above";
type Selection =
  | { kind: "spot"; line: number; offset: number; text: string }
  | { kind: "line"; line: number }
  | { kind: "chord"; ref: ChordRef; row: boolean; moving: boolean }
  | null;

const chip = "rounded-md border border-transparent px-1 font-mono text-sm font-semibold text-blue-700 hover:border-rose-300 hover:bg-rose-50 aria-pressed:border-rose-700 aria-pressed:bg-rose-50 dark:text-blue-300";
const action = "inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 hover:bg-stone-50";

/**
 * Chords placed by pointing: pick a syllable (or a line, for chords above it),
 * then a chord. Every change is ordinary song text, so it can be undone.
 */
export function ChordPlacer({ source, onChange }: { source: string; onChange: (next: string) => void }) {
  const [mode, setMode] = useState<Mode>("inline");
  const [selection, setSelection] = useState<Selection>(null);
  const [custom, setCustom] = useState("");
  const lines = useMemo(() => placementLines(source), [source]);
  const palette = useMemo(() => {
    const { used, inKey } = suggestChords(source);
    return [...new Set([...used, ...inKey])];
  }, [source]);

  // Positions refer to the text as it was; any change makes them stale.
  useEffect(() => setSelection(null), [source]);

  const moving = selection?.kind === "chord" && selection.moving ? selection.ref : null;

  // The picker sticks to the bottom of the screen: never let it cover what was picked.
  const lyrics = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const picked = lyrics.current?.querySelector('[aria-pressed="true"]')?.getBoundingClientRect();
    const covered = picked && bar.current ? picked.bottom + 8 - bar.current.getBoundingClientRect().top : 0;
    if (covered > 0) window.scrollBy({ top: covered });
  }, [selection]);

  const pickSpot = (line: number, offset: number, text: string) => {
    if (moving) onChange(moveChord(source, moving, mode === "above" ? { line, above: true } : { line, offset }));
    else setSelection(mode === "above" ? { kind: "line", line } : { kind: "spot", line, offset, text });
  };

  const choose = (chord: string) => {
    if (!selection || !parseChord(chord)) return;
    if (selection.kind === "spot") onChange(insertChord(source, selection.line, selection.offset, chord));
    else if (selection.kind === "line") onChange(addChordAbove(source, selection.line, chord));
    else onChange(replaceChord(source, selection.ref, chord));
    setCustom("");
  };

  const chordButton = (ref: ChordRef, row: boolean) => {
    const selected = selection?.kind === "chord" && selection.ref.line === ref.line && selection.ref.start === ref.start;
    return (
      <button
        key={`${ref.line}-${ref.start}`}
        type="button"
        aria-pressed={selected}
        aria-label={`Acorde ${ref.name}, linha ${ref.line + 1}`}
        onClick={() => setSelection(selected ? null : { kind: "chord", ref, row, moving: false })}
        onKeyDown={event => { if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); onChange(removeChord(source, ref)); } }}
        className={chip}
      >
        {ref.name}
      </button>
    );
  };

  const renderLine = (line: PlacementLine) => {
    if (line.kind === "blank") return <div key={line.line} className="h-4" />;
    if (line.kind === "section") return <p key={line.line} className="mt-3 text-sm font-semibold text-blue-700 dark:text-blue-300">{line.text}</p>;
    if (line.kind === "row") {
      return (
        <div key={line.line} className="my-1 flex flex-wrap items-center gap-2">
          {line.label && <span className="text-xs text-stone-500">{line.label}</span>}
          {line.chords.map(ref => chordButton(ref, true))}
        </div>
      );
    }
    const target = selection?.kind === "line" && selection.line === line.line;
    return (
      <div key={line.line} className={`rounded-lg px-1 py-0.5 ${target ? "bg-rose-50" : ""}`}>
        {(line.above.length > 0 || mode === "above") && (
          <div className="flex min-h-7 flex-wrap items-center gap-1.5">
            {line.above.map(ref => chordButton(ref, true))}
            {mode === "above" && (
              <button type="button" onClick={() => pickSpot(line.line, 0, "")} aria-label={`Juntar acorde por cima da linha ${line.line + 1}`} className="h-6 rounded-md border border-dashed border-stone-300 px-2 text-xs text-stone-500 hover:border-rose-400 hover:text-rose-700">+</button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-end">
          {line.spots.map((spot, index) => {
            const selected = selection?.kind === "spot" && selection.line === line.line && selection.offset === spot.offset;
            return (
              <span key={index} className={`inline-flex flex-col items-start ${spot.space ? "mr-[0.35em]" : ""}`}>
                {line.spots.some(item => item.chords.length) && (
                  <span className="flex min-h-6 gap-0.5">{spot.chords.map(ref => chordButton(ref, false))}</span>
                )}
                {spot.note ? (
                  <span className="text-stone-500">{spot.text}</span>
                ) : (
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={spot.text ? `Sílaba ${spot.text}, linha ${line.line + 1}` : `Fim da linha ${line.line + 1}`}
                    onClick={() => pickSpot(line.line, spot.offset, spot.text)}
                    className={`rounded text-stone-900 hover:bg-rose-100 aria-pressed:bg-rose-200 ${spot.text ? "" : "ml-1 min-w-6 text-center text-stone-300"}`}
                  >
                    {spot.text || "·"}
                  </button>
                )}
              </span>
            );
          })}
        </div>
      </div>
    );
  };

  const prompt = !selection
    ? mode === "inline" ? "Carrega numa sílaba para pôr um acorde, ou num acorde para o mudar." : "Carrega numa linha para lhe juntar acordes por cima."
    : selection.kind === "spot" ? `Acorde em “${selection.text || "fim da linha"}”:`
      : selection.kind === "line" ? `Acorde por cima da linha ${selection.line + 1}:`
        : selection.moving ? `Carrega no novo sítio do ${selection.ref.name}.` : `${selection.ref.name} · mudar para:`;

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white px-3 py-1.5">
        <span className="text-xs font-medium uppercase tracking-widest text-stone-500">Colocar acordes</span>
        <div role="group" aria-label="Onde ficam os acordes" className="inline-flex gap-1 rounded-lg bg-stone-100 p-1">
          {([["inline", "No meio da letra"], ["above", "Por cima da linha"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => { setMode(value); if (!moving) setSelection(null); }} className="min-h-9 rounded-md px-3 text-sm font-medium text-stone-600 aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm">
              {label}
            </button>
          ))}
        </div>
      </div>

      <div ref={lyrics} className="min-h-[22rem] flex-1 p-4 leading-relaxed sm:p-6">
        {source.trim() ? lines.map(renderLine) : <p className="py-16 text-center text-sm text-stone-500">Escreve primeiro a letra; depois coloca aqui os acordes.</p>}
      </div>

      <div ref={bar} className="sticky bottom-16 z-20 space-y-2 border-t border-stone-200 bg-white p-3" onKeyDown={event => { if (event.key === "Escape") setSelection(null); }}>
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="text-sm text-stone-600">{prompt}</p>
          {selection && (
            <button type="button" onClick={() => setSelection(null)} aria-label="Cancelar" className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {selection && !moving && (
          <div className="flex items-center gap-1.5 overflow-x-auto [&>*]:shrink-0 sm:flex-wrap">
            {palette.map(chord => (
              <button key={chord} type="button" onClick={() => choose(chord)} className="h-10 rounded-lg border border-stone-200 bg-white px-3 font-mono text-sm font-semibold text-blue-700 hover:border-rose-300 hover:bg-rose-50 dark:text-blue-300">
                {chord}
              </button>
            ))}
            <form onSubmit={event => { event.preventDefault(); choose(custom); }}>
              <input value={custom} onChange={event => setCustom(event.target.value)} aria-label="Outro acorde" aria-invalid={custom !== "" && !parseChord(custom)} placeholder="Outro…" maxLength={20} className="h-10 w-24 rounded-lg border border-stone-200 bg-white px-3 font-mono text-sm text-stone-900 aria-[invalid=true]:text-rose-700" />
            </form>
          </div>
        )}
        {selection?.kind === "chord" && !selection.moving && (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={action} onClick={() => setSelection({ ...selection, moving: true })}><Move className="h-4 w-4" aria-hidden="true" /> Mover</button>
            {selection.row ? (
              <>
                <button type="button" className={action} onClick={() => onChange(swapChord(source, selection.ref, -1))} aria-label="Trocar com o anterior"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></button>
                <button type="button" className={action} onClick={() => onChange(swapChord(source, selection.ref, 1))} aria-label="Trocar com o seguinte"><ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
              </>
            ) : (
              <button type="button" className={action} onClick={() => onChange(moveChord(source, selection.ref, { line: selection.ref.line, above: true }))}><ArrowUpToLine className="h-4 w-4" aria-hidden="true" /> Pôr por cima</button>
            )}
            <button type="button" className={`${action} !text-rose-700`} onClick={() => onChange(removeChord(source, selection.ref))}><Trash2 className="h-4 w-4" aria-hidden="true" /> Apagar</button>
          </div>
        )}
      </div>
    </div>
  );
}
