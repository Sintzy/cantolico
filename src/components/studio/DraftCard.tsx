"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FilePen } from "lucide-react";

import { surface } from "./kit";

export const NEW_SONG_DRAFT = "cantolico:draft:new-song";

/** The new song left half written in this browser, if there is one. */
export function useNewSongDraft() {
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(NEW_SONG_DRAFT) ?? "null");
      if (draft && (draft.title?.trim() || draft.markdown?.trim())) setTitle(draft.title?.trim() || "Cântico sem título");
    } catch {
      // A damaged draft is simply not offered.
    }
  }, []);
  return title;
}

export function DraftCard() {
  const title = useNewSongDraft();
  if (!title) return null;
  return (
    <Link href="/studio/new" prefetch={false} className={`${surface} group flex items-center gap-4 p-4 transition-shadow hover:shadow-sm`}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50"><FilePen className="h-5 w-5 text-amber-700" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-widest text-stone-500">Rascunho neste dispositivo</span>
        <span className="block truncate font-semibold text-stone-900 group-hover:text-rose-700">{title}</span>
      </span>
      <span className="text-sm font-medium text-rose-700">Continuar</span>
    </Link>
  );
}
