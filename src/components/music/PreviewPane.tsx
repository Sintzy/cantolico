"use client";

import { useDeferredValue, useMemo, useState } from "react";

import { detectKey, formatKeyLabel, transposeSource } from "@/lib/music";
import { ToolButton } from "./EditorToolbar";
import { SongSheet } from "./SongSheet";

const SCALES = [0.85, 1, 1.15, 1.3, 1.5];

/** The song exactly as readers see it. Its controls never change the text being edited. */
export function PreviewPane({ source }: { source: string }) {
  const deferred = useDeferredValue(source);
  const [transposition, setTransposition] = useState(0);
  const [showChords, setShowChords] = useState(true);
  const [scale, setScale] = useState(1);
  const key = useMemo(() => detectKey(transposeSource(deferred, transposition)), [deferred, transposition]);
  const step = (direction: number) =>
    setScale(current => SCALES[Math.max(0, Math.min(SCALES.length - 1, SCALES.indexOf(current) + direction))]);

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-stone-200 bg-white px-3 py-1.5">
        <span className="mr-auto text-xs font-medium uppercase tracking-widest text-stone-500">
          Pré-visualização · {formatKeyLabel(key)}
        </span>
        <ToolButton label="Pré-visualizar meio tom abaixo" onClick={() => setTransposition(value => Math.max(-11, value - 1))}>−</ToolButton>
        <output aria-label="Transposição da pré-visualização" className="w-8 text-center text-sm font-semibold tabular-nums">{transposition > 0 ? `+${transposition}` : transposition}</output>
        <ToolButton label="Pré-visualizar meio tom acima" onClick={() => setTransposition(value => Math.min(11, value + 1))}>+</ToolButton>
        <ToolButton label="Diminuir texto" onClick={() => step(-1)}>A−</ToolButton>
        <ToolButton label="Aumentar texto" onClick={() => step(1)}>A+</ToolButton>
        <ToolButton label="Mostrar acordes" aria-pressed={showChords} onClick={() => setShowChords(value => !value)}>Acordes</ToolButton>
      </div>
      <div className="min-h-[26rem] overflow-x-auto p-5 sm:p-6" style={{ fontSize: `${scale}rem` }}>
        {deferred.trim()
          ? <SongSheet source={deferred} transpose={transposition} showChords={showChords} />
          : <p className="py-16 text-center text-sm text-stone-500">A pré-visualização aparece aqui enquanto escreves.</p>}
      </div>
    </div>
  );
}
