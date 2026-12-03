"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Send } from "lucide-react";

import { DraftCard } from "@/components/studio/DraftCard";
import { EmptyState, SongIcon, StudioPage, surface, Tabs } from "@/components/studio/kit";
import { formatDate, Notice } from "@/components/studio/Notice";
import { SuggestionList } from "@/components/studio/SuggestionList";
import { useJson } from "@/components/studio/useJson";
import { Badge } from "@/components/ui/badge";

type Tab = "enviados" | "sugestoes";
const STATUS: Record<string, string> = { PENDING: "À espera de revisão", APPROVED: "Publicado", REJECTED: "Não aceite" };

interface Submission { id: string; title: string; status: string; rejectionReason: string | null; createdAt: string }

function Submissions() {
  const { data, error, reload } = useJson<{ submissions: Submission[] }>("/api/studio/mine");
  if (error) return <Notice tone="error">{error} <button type="button" className="underline" onClick={reload}>Tentar novamente</button></Notice>;
  if (!data) return <p role="status" className="text-sm text-stone-500">A carregar…</p>;
  if (!data.submissions.length) {
    return (
      <EmptyState icon={Send} title="Ainda não enviaste cânticos">
        Conheces um cântico que falta? <Link href="/studio/new" prefetch={false} className="underline">Envia-o</Link>.
      </EmptyState>
    );
  }
  return (
    <ul className="space-y-3">
      {data.submissions.map(item => (
        <li key={item.id} className={`${surface} flex items-center gap-4 p-4`}>
          <SongIcon />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-stone-900">{item.title}</span>
              <Badge variant={item.status === "PENDING" ? "outline" : "secondary"}>{STATUS[item.status] ?? item.status}</Badge>
            </div>
            <p className="text-xs text-stone-500">Enviado {formatDate(item.createdAt)}</p>
            {item.status === "REJECTED" && item.rejectionReason && <p className="mt-1 text-sm text-stone-600">Motivo: {item.rejectionReason}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function MinePage() {
  const [tab, setTab] = useState<Tab>("enviados");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "sugestoes") setTab("sugestoes");
  }, []);

  return (
    <StudioPage title="Os meus" description="O que escreveste, enviaste e sugeriste.">
      <DraftCard />
      <Tabs label="Mostrar" value={tab} onChange={setTab} options={[{ value: "enviados", label: "Cânticos enviados" }, { value: "sugestoes", label: "Sugestões" }]} />
      {tab === "enviados"
        ? <Submissions />
        : <SuggestionList query="?mine=1" empty="Ainda não sugeriste alterações. Abre um cântico na Biblioteca para começar." />}
    </StudioPage>
  );
}
