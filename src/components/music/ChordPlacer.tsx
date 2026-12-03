"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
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
const action = "inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900";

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

  const picked = !selection || moving ? null : selection.kind === "chord" ? selection.ref.line : selection.line;
  const title = !selection ? ""
    : selection.kind === "spot" ? `Acorde em “${selection.text || "fim da linha"}”`
      : selection.kind === "line" ? `Acorde por cima da linha ${selection.line + 1}`
        : `Mudar ${selection.ref.name}`;

  /** Opens right under what was picked, so the eyes never leave the line. */
  const picker = selection && (
    <div role="group" aria-label={title} onKeyDown={event => { if (event.key === "Escape") setSelection(null); }} className="my-2 max-w-xl space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-2">
      <div className="flex items-center gap-1">
        <p role="status" className="min-w-0 flex-1 truncate px-1 text-sm font-medium text-stone-700">{title}</p>
        {selection.kind === "chord" && (
          <>
            <button type="button" className={action} onClick={() => setSelection({ ...selection, moving: true })} aria-label="Mover" title="Mover"><Move className="h-4 w-4" aria-hidden="true" /></button>
            {selection.row ? (
              <>
                <button type="button" className={action} onClick={() => onChange(swapChord(source, selection.ref, -1))} aria-label="Trocar com o anterior" title="Trocar com o anterior"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></button>
                <button type="button" className={action} onClick={() => onChange(swapChord(source, selection.ref, 1))} aria-label="Trocar com o seguinte" title="Trocar com o seguinte"><ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
              </>
            ) : (
              <button type="button" className={action} onClick={() => onChange(moveChord(source, selection.ref, { line: selection.ref.line, above: true }))} aria-label="Pôr por cima" title="Pôr por cima"><ArrowUpToLine className="h-4 w-4" aria-hidden="true" /></button>
            )}
            <button type="button" className={`${action} !text-rose-700`} onClick={() => onChange(removeChord(source, selection.ref))} aria-label="Apagar" title="Apagar"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
          </>
        )}
        <button type="button" onClick={() => setSelection(null)} aria-label="Cancelar" className={action}><X className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {palette.map(chord => (
          <button key={chord} type="button" onClick={() => choose(chord)} className="h-10 min-w-11 rounded-lg border border-stone-200 bg-white px-2.5 font-mono text-sm font-semibold text-blue-700 hover:border-rose-300 hover:bg-rose-50 dark:text-blue-300">
            {chord}
          </button>
        ))}
        <form onSubmit={event => { event.preventDefault(); choose(custom); }}>
          <input value={custom} onChange={event => setCustom(event.target.value)} aria-label="Outro acorde" aria-invalid={custom !== "" && !parseChord(custom)} placeholder="Outro…" maxLength={20} className="h-10 w-24 rounded-lg border border-stone-200 bg-white px-3 font-mono text-sm text-stone-900 aria-[invalid=true]:text-rose-700" />
        </form>
      </div>
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-stone-100 px-3 py-1.5">
        <div role="group" aria-label="Onde ficam os acordes" className="inline-flex gap-1 rounded-lg bg-stone-100 p-1">
          {([["inline", "Na letra"], ["above", "Por cima"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => { setMode(value); if (!moving) setSelection(null); }} className="min-h-8 rounded-md px-3 text-sm font-medium text-stone-600 aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm">
              {label}
            </button>
          ))}
        </div>
        {moving ? (
          <p role="status" className="flex items-center gap-1 text-sm font-medium text-rose-700">
            Carrega no novo sítio do {moving.name}.
            <button type="button" onClick={() => setSelection(null)} className="min-h-9 rounded-md px-2 text-stone-600 underline">Cancelar</button>
          </p>
        ) : (
          <p className="text-xs text-stone-500">{mode === "inline" ? "Carrega numa sílaba ou num acorde." : "Carrega numa linha ou num acorde."}</p>
        )}
      </div>

      <div className="min-h-[22rem] flex-1 p-4 leading-relaxed sm:p-6">
        {source.trim()
          ? lines.map(line => <Fragment key={line.line}>{renderLine(line)}{picked === line.line && picker}</Fragment>)
          : <p className="py-16 text-center text-sm text-stone-500">Escreve primeiro a letra; depois coloca aqui os acordes.</p>}
      </div>
    </div>
  );
}
