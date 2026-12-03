"use client";

import Link from "next/link";
import { FileText, History, PenLine } from "lucide-react";

import { ContributorList, type ContributorView } from "@/components/Contributors";
import { SectionTitle, SidebarTitle } from "./titles";

const item = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-50 hover:text-rose-700";
const icon = "h-4 w-4 shrink-0 text-stone-400";

/** Quiet links beside the song: export it, improve it, see how it changed. */
export function SongTools({ songId, canPublish, onExport }: { songId: string; canPublish: boolean; onExport?: () => void }) {
  return (
    <nav aria-label="Ferramentas" className="bg-white rounded-xl border border-stone-200 p-3">
      <div className="px-2 pb-1 pt-1"><SidebarTitle>Ferramentas</SidebarTitle></div>
      {onExport && (
        <button type="button" onClick={onExport} className={item}>
          <FileText className={icon} aria-hidden="true" /> Exportar PDF
        </button>
      )}
      <Link href={`/studio/songs/${songId}`} prefetch={false} className={item}>
        <PenLine className={icon} aria-hidden="true" /> {canPublish ? "Editar no Studio" : "Sugerir alteração"}
      </Link>
      <Link href={`/studio/songs/${songId}/history`} prefetch={false} className={item}>
        <History className={icon} aria-hidden="true" /> Histórico de versões
      </Link>
    </nav>
  );
}

/** Everyone who helped, at the end of the song. */
export function SongContributors({ people }: { people: ContributorView[] }) {
  if (!people.length) return null;
  return (
    <section id="contribuidores" aria-labelledby="contribuidores-title" className="scroll-mt-24 space-y-4">
      <div id="contribuidores-title"><SectionTitle>Contribuidores</SectionTitle></div>
      <div className="bg-white rounded-xl border border-stone-200 p-5">
        <ContributorList people={people} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" />
      </div>
    </section>
  );
}
