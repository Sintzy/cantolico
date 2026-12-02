"use client";

import Link from "next/link";
import { GitPullRequest } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { SuggestionStatus } from "@/lib/studio/suggestions";
import { EmptyState, Initials, surface } from "./kit";
import { formatDate, Notice } from "./Notice";
import { useJson } from "./useJson";

export const STATUS_LABELS: Record<SuggestionStatus, string> = {
  PENDING: "Pendente", ACCEPTED: "Aceite", REJECTED: "Rejeitada", WITHDRAWN: "Retirada",
};

interface Row {
  id: string;
  status: SuggestionStatus;
  note: string | null;
  reviewNote: string | null;
  createdAt: string;
  authorName: string | null;
  song: { title: string } | null;
}

export function SuggestionList({ query, empty }: { query: string; empty: string }) {
  const { data, error, reload } = useJson<{ available: boolean; suggestions: Row[] }>(`/api/studio/suggestions${query}`);

  if (error) return <Notice tone="error">{error} <button type="button" className="underline" onClick={reload}>Tentar novamente</button></Notice>;
  if (!data) return <p role="status" className="text-sm text-stone-500">A carregar sugestões…</p>;
  if (!data.available) return <Notice tone="warning">As sugestões ainda não estão disponíveis: falta aplicar a migração da base de dados.</Notice>;
  if (!data.suggestions.length) return <EmptyState icon={GitPullRequest} title="Sem sugestões">{empty}</EmptyState>;

  return (
    <ul className="space-y-3">
      {data.suggestions.map(item => (
        <li key={item.id}>
          <Link href={`/studio/suggestions/${item.id}`} prefetch={false} className={`${surface} group flex gap-4 p-4 transition-shadow hover:shadow-sm`}>
            <Initials name={item.authorName} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-stone-900 group-hover:text-rose-700">{item.song?.title ?? "Cântico removido"}</span>
                <Badge variant={item.status === "PENDING" ? "outline" : "secondary"}>{STATUS_LABELS[item.status]}</Badge>
              </span>
              <span className="block text-xs text-stone-500">{item.authorName ?? "Conta removida"} · {formatDate(item.createdAt)}</span>
              {item.note && <span className="mt-2 line-clamp-1 text-sm text-stone-600">“{item.note}”</span>}
              {item.reviewNote && <span className="mt-1 block text-sm text-stone-600">Resposta: {item.reviewNote}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
