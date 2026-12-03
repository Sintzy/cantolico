"use client";

import { StudioButton } from "./SongStudio";

export function DraftBanner({ title, onRestore, onDiscard }: { title: string; onRestore: () => void; onDiscard: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
      <span>Há um rascunho guardado neste dispositivo{title ? `: “${title}”` : ""}.</span>
      <div className="flex gap-2">
        <StudioButton variant="secondary" onClick={onDiscard}>Descartar</StudioButton>
        <StudioButton onClick={onRestore}>Recuperar rascunho</StudioButton>
      </div>
    </div>
  );
}
