"use client";

import { useState } from "react";
import { InstrumentLabels, SongTypeLabels, getLiturgicalMomentLabel, type Instrument, type SongType } from "@/lib/constants";
import { diffLines } from "@/lib/studio/diff";
import { changedFields, FIELD_LABELS, type SongField, type SongState } from "@/lib/studio/song-state";
import { SongCompare } from "./SongCompare";

function describe(field: SongField, value: SongState[SongField]): string {
  if (Array.isArray(value)) {
    return value.map(item => (field === "moments" ? getLiturgicalMomentLabel(item) : item)).join(", ") || "—";
  }
  if (field === "instrument") return InstrumentLabels[value as Instrument] ?? (String(value) || "—");
  if (field === "type") return SongTypeLabels[value as SongType] ?? String(value);
  if (field === "capo") return value ? `${value}ª casa` : "Sem capo";
  return String(value) || "—";
}

const STYLE = {
  same: "text-stone-600",
  added: "bg-emerald-500/15 text-emerald-900 dark:text-emerald-200",
  removed: "bg-rose-500/15 text-rose-900 line-through decoration-rose-400 dark:text-rose-200",
};
const SIGN = { same: " ", added: "+", removed: "−" };
const SPOKEN = { same: "", added: "Linha adicionada: ", removed: "Linha removida: " };

/** What differs between two versions of a song. */
export function StateDiff({ before, after, conflicts = [] }: { before: SongState; after: SongState; conflicts?: SongField[] }) {
  const [view, setView] = useState<"sheet" | "text">("sheet");
  const fields = changedFields(before, after);
  if (!fields.length) return <p className="text-sm text-stone-500">Sem diferenças.</p>;

  return (
    <div className="space-y-4">
      {fields.map(field => (
        <section key={field} className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <h3 className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50 px-4 py-2 text-xs font-semibold uppercase tracking-widest text-stone-500">
            {FIELD_LABELS[field]}
            {conflicts.includes(field) && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 normal-case tracking-normal text-amber-800 dark:text-amber-300">Alterado também entretanto</span>
            )}
          </h3>
          {field === "markdown" ? (
            <>
              <div role="group" aria-label="Como comparar" className="m-2 inline-flex gap-1 rounded-lg bg-stone-100 p-1">
                {([["sheet", "Como se vê"], ["text", "Texto"]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)} className="min-h-9 rounded-md px-3 text-sm font-medium text-stone-600 aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm">{label}</button>
                ))}
              </div>
              {view === "sheet" ? <SongCompare before={before.markdown} after={after.markdown} /> : (
                <div className="overflow-x-auto py-2 font-mono text-sm leading-6">
                  {diffLines(before.markdown, after.markdown).map((line, index) => (
                    <div key={index} className={`flex gap-3 whitespace-pre px-4 ${STYLE[line.kind]}`}>
                      <span className="w-3 shrink-0 select-none" aria-hidden="true">{SIGN[line.kind]}</span>
                      <span><span className="sr-only">{SPOKEN[line.kind]}</span>{line.text || " "}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <dl className="grid gap-2 p-4 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-stone-500">Antes</dt><dd className={`break-words rounded px-2 py-1 ${STYLE.removed}`}>{describe(field, before[field])}</dd></div>
              <div><dt className="text-xs text-stone-500">Depois</dt><dd className={`break-words rounded px-2 py-1 ${STYLE.added}`}>{describe(field, after[field])}</dd></div>
            </dl>
          )}
        </section>
      ))}
    </div>
  );
}
