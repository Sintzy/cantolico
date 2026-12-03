"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { applyLegacyFixes, type LegacyFix } from "@/lib/music";
import { SongSheet } from "./SongSheet";

const TITLES: Record<LegacyFix["kind"], string> = {
  "attach-row": "Acordes por cima da letra",
  "separate-passage": "Introdução ou passagem",
  "remove-marker": "Marcador antigo",
};

/** The changed line with the line below it, so the reader sees how it will look. */
function snippet(rows: string[], fix: LegacyFix, line: string | null) {
  const below = rows[fix.line]?.trim() ? rows[fix.line] : "";
  return [line, below].filter(text => text !== null && text !== "").join("\n");
}

/**
 * Shows every proposed fix for an old layout with how it looks now and after,
 * so a person accepts each one. Introductions stay introductions.
 */
export function LegacyFixDialog({ open, source, fixes, onClose, onApply }: {
  open: boolean;
  source: string;
  fixes: LegacyFix[];
  onClose: () => void;
  onApply: (next: string) => void;
}) {
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const rows = useMemo(() => source.replace(/\r\n?/g, "\n").split("\n"), [source]);
  const [intros, setIntros] = useState<Set<number>>(new Set());
  const choice = (fix: LegacyFix): LegacyFix => (intros.has(fix.line) && fix.asIntroduction ? { ...fix, after: fix.asIntroduction } : fix);
  const accepted = fixes.filter(fix => !skipped.has(fix.line)).map(choice);

  const flip = (line: number) => (current: Set<number>) => {
    const next = new Set(current);
    if (next.has(line)) next.delete(line); else next.add(line);
    return next;
  };
  const toggle = (line: number) => setSkipped(flip(line));

  return (
    <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] flex-col bg-white sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Rever formato antigo</DialogTitle>
          <DialogDescription>
            Confirma cada alteração. Acordes soltos sem letra por baixo continuam a ser introdução ou passagem.
          </DialogDescription>
        </DialogHeader>

        <ul className="-mx-1 flex-1 space-y-3 overflow-y-auto px-1">
          {fixes.map(fix => {
            const on = !skipped.has(fix.line);
            return (
              <li key={fix.line} className="rounded-xl border border-stone-200 p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={on} onChange={() => toggle(fix.line)} className="mt-1 h-4 w-4 accent-rose-700" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-stone-900">Linha {fix.line} · {TITLES[fix.kind]}</span>
                    <span className="block text-sm text-stone-500">{intros.has(fix.line) ? "Ficam como introdução, separados da letra por uma linha em branco." : fix.reason}</span>
                  </span>
                </label>
                {fix.asIntroduction && on && (
                  <div role="group" aria-label={`O que são os acordes da linha ${fix.line}`} className="mt-3 inline-flex gap-1 rounded-lg bg-stone-100 p-1">
                    {([[false, "Acordes da letra"], [true, "É introdução"]] as const).map(([intro, label]) => (
                      <button key={label} type="button" aria-pressed={intros.has(fix.line) === intro} onClick={() => { if (intros.has(fix.line) !== intro) setIntros(flip(fix.line)); }} className="min-h-9 rounded-md px-3 text-sm font-medium text-stone-600 aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm">
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {fix.kind !== "remove-marker" && (
                  <div className={`mt-3 grid gap-3 sm:grid-cols-2 ${on ? "" : "opacity-50"}`}>
                    {([["Agora", fix.before], ["Depois", choice(fix).after]] as const).map(([label, line]) => (
                      <div key={label} className="min-w-0 rounded-lg bg-stone-50 p-3">
                        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
                        <SongSheet source={snippet(rows, fix, line)} className="text-sm" />
                        <code className="mt-2 block truncate text-xs text-stone-500">{line?.trimEnd()}</code>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!accepted.length} onClick={() => onApply(applyLegacyFixes(source, accepted))}>
            Aplicar {accepted.length} {accepted.length === 1 ? "alteração" : "alterações"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
