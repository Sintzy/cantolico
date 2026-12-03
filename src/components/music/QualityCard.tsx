"use client";

import { Check, Circle } from "lucide-react";

import { extractChords, keyOfChord, parseChord } from "@/lib/music";
import { songHealth, type CheckId } from "@/lib/studio/health";
import type { SongState } from "@/lib/studio/song-state";

/** Where each check is fixed in the editor. */
const TARGETS: Record<CheckId, string> = {
  format: "song-warnings",
  chords: "song-source",
  moments: "song-moments",
  key: "song-key",
  listen: "song-youtube",
  author: "song-author",
  tags: "song-tag",
};

function jumpTo(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  if (element instanceof HTMLDetailsElement) element.open = true;
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  const field = element.matches("input, textarea, button, summary") ? element : element.querySelector<HTMLElement>("input, textarea, button, summary");
  (field as HTMLElement | null)?.focus({ preventScroll: true });
}

/**
 * What the song still lacks, with a way to fix each point. `onSetKey` lets the
 * key be taken from the first chord in one click.
 */
export function QualityCard({ song, hasAudio = false, onSetKey, skip = [] }: {
  song: SongState;
  hasAudio?: boolean;
  onSetKey?: (key: string) => void;
  /** Checks this screen cannot fix. */
  skip?: CheckId[];
}) {
  const checks = songHealth(song, { hasAudio }).checks.filter(check => !skip.includes(check.id));
  const score = Math.round((checks.filter(check => check.done).length / checks.length) * 100);
  const first = song.type === "ACORDES" ? parseChord(extractChords(song.markdown)[0] ?? "") : null;
  const detected = first ? `${keyOfChord(first).root}${keyOfChord(first).minor ? "m" : ""}` : null;
  const done = checks.filter(check => check.done).length;

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-stone-500">
          <span className="border-b border-stone-200 pb-1">Qualidade</span>
        </h2>
        <span className="text-xs tabular-nums text-stone-500">{done} de {checks.length}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="Qualidade do cântico" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${score === 100 ? "bg-emerald-500" : "bg-rose-600"}`} style={{ width: `${score}%` }} />
      </div>
      <ul className="-mx-2">
        {checks.map(check => (
          <li key={check.id}>
            {check.done ? (
              <span className="flex min-h-10 items-center gap-2.5 px-2 text-sm text-stone-500">
                <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /> {check.label}
              </span>
            ) : (
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => jumpTo(TARGETS[check.id])} className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 text-left text-sm hover:bg-stone-50">
                  <Circle className="h-4 w-4 shrink-0 text-stone-300" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block font-medium text-stone-900">{check.label}</span>
                    {check.hint && <span className="block text-xs text-stone-500">{check.hint}</span>}
                  </span>
                </button>
                {check.id === "key" && detected && onSetKey && (
                  <button type="button" onClick={() => onSetKey(detected)} className="shrink-0 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50">
                    Usar {detected}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
