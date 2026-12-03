'use client';

import { ChevronDown, Copy } from 'lucide-react';
import { toast } from 'sonner';

/**
 * The words alone, to read, copy or project. It is part of the page even when
 * closed, so a line searched on the web finds the song.
 */
export function PlainLyrics({ title, lyrics }: { title: string; lyrics: string }) {
  if (!lyrics) return null;
  const copy = () => navigator.clipboard.writeText(lyrics).then(() => toast.success('Letra copiada'), () => toast.error('Não foi possível copiar'));
  return (
    <details className="group rounded-2xl border border-stone-200 bg-white">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 sm:px-6 [&::-webkit-details-marker]:hidden">
        <h2 className="text-sm font-medium text-stone-700">Letra de «{title}» sem acordes</h2>
        <ChevronDown className="h-4 w-4 shrink-0 text-stone-500 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="border-t border-stone-100 px-4 py-4 sm:px-6">
        <p className="whitespace-pre-line text-base leading-relaxed text-stone-800">{lyrics}</p>
        <button type="button" onClick={copy} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-200 px-4 text-sm font-medium text-stone-700 hover:bg-stone-50">
          <Copy className="h-4 w-4" aria-hidden="true" /> Copiar letra
        </button>
      </div>
    </details>
  );
}
