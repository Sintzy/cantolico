"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, GitPullRequest, History as HistoryIcon, MessageSquarePlus, PenLine, RotateCcw, Sparkles, Webhook, XCircle } from "lucide-react";

import { PersonAvatar } from "@/components/Contributors";
import { StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { EmptyState, StudioPage, surface, Tabs } from "@/components/studio/kit";
import { formatDate, Notice, timeAgo } from "@/components/studio/Notice";
import { requestJson, useJson } from "@/components/studio/useJson";
import type { ActivityItem, ActivityKind } from "@/lib/studio/activity";

interface Page { available: boolean; items: ActivityItem[]; next: string | null }

const KINDS: Record<ActivityKind, { verb: string; icon: typeof PenLine }> = {
  original: { verb: "publicou", icon: Sparkles },
  edit: { verb: "editou", icon: PenLine },
  suggestion: { verb: "sugeriu uma alteração a", icon: GitPullRequest },
  restore: { verb: "repôs uma versão anterior de", icon: RotateCcw },
  api: { verb: "atualizou por integração", icon: Webhook },
  external: { verb: "alterou fora do Studio", icon: HistoryIcon },
  suggested: { verb: "sugeriu uma alteração a", icon: MessageSquarePlus },
  rejected: { verb: "recusou uma sugestão para", icon: XCircle },
};

type Filter = "all" | "changes" | "suggestions";
const isSuggestion = (kind: ActivityKind) => kind === "suggested" || kind === "rejected";

function day(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86400000);
  if (date.toDateString() === today.toDateString()) return "Hoje";
  if (date.toDateString() === yesterday.toDateString()) return "Ontem";
  return date.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long", ...(date.getFullYear() !== today.getFullYear() && { year: "numeric" }) });
}

export default function ActivityPage() {
  const { data, error } = useJson<Page>("/api/studio/activity");
  const [more, setMore] = useState<ActivityItem[]>([]);
  const [next, setNext] = useState<string | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  if (error) return <div className="mx-auto w-full max-w-screen-md px-5 py-10"><Notice tone="error">{error}</Notice></div>;
  if (!data) return <StudioLoading label="A carregar a atividade…" />;

  const cursor = next === undefined ? data.next : next;
  const all = [...data.items, ...more];
  const showsSuggestions = all.some(item => isSuggestion(item.kind));
  const items = all.filter(item => filter === "all" || (filter === "suggestions") === isSuggestion(item.kind));

  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    setFailed(null);
    try {
      const page = await requestJson<Page>(`/api/studio/activity?before=${encodeURIComponent(cursor)}`);
      setMore(current => [...current, ...page.items.filter(item => !current.some(known => known.id === item.id) && !data.items.some(known => known.id === item.id))]);
      setNext(page.next);
    } catch (problem) {
      setFailed(problem instanceof Error ? problem.message : "Não foi possível carregar mais");
    } finally {
      setLoading(false);
    }
  };

  return (
    <StudioPage title="Atividade" description="As últimas alterações aos cânticos, feitas por qualquer pessoa.">
      {!data.available ? (
        <Notice tone="warning">A atividade ainda não está disponível: falta aplicar a migração da base de dados.</Notice>
      ) : (
        <div className="mx-auto max-w-3xl space-y-6">
          {showsSuggestions && (
            <Tabs label="Mostrar" value={filter} onChange={setFilter} options={[
              { value: "all", label: "Tudo" },
              { value: "changes", label: "Alterações" },
              { value: "suggestions", label: "Sugestões" },
            ]} />
          )}

          {!items.length ? (
            <EmptyState icon={Activity} title="Ainda sem atividade">As alterações aos cânticos aparecem aqui.</EmptyState>
          ) : (
            <ol className="space-y-6">
              {items.map((item, index) => {
                const kind = KINDS[item.kind];
                const href = item.suggestionId && isSuggestion(item.kind) ? `/studio/suggestions/${item.suggestionId}` : `/studio/songs/${item.song.id}/history`;
                const newDay = index === 0 || day(items[index - 1].at) !== day(item.at);
                return (
                  <li key={item.id}>
                    {newDay && <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-stone-500">{day(item.at)}</h2>}
                    <article className={`${surface} flex gap-3 p-4`}>
                      <div className="relative shrink-0 self-start">
                        <PersonAvatar name={item.person?.name ?? null} image={item.person?.image} className="h-10 w-10 text-xs" />
                        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-stone-200 bg-white">
                          <kind.icon className="h-3 w-3 text-rose-600" aria-hidden="true" />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-relaxed text-stone-700">
                          <span className="font-semibold text-stone-900">{item.person?.name ?? "Alguém"}</span>{" "}
                          {kind.verb}{" "}
                          <Link href={href} prefetch={false} className="font-semibold text-stone-900 underline-offset-2 hover:text-rose-700 hover:underline">{item.song.title}</Link>
                          {item.kind === "suggestion" && <span className="text-stone-500">, aceite{item.reviewer ? ` por ${item.reviewer}` : ""}</span>}
                        </p>
                        <p className="mt-0.5 text-xs text-stone-500">
                          {item.version !== null && <>Versão {item.version} · </>}
                          <time dateTime={item.at} title={formatDate(item.at)}>{timeAgo(item.at)}</time>
                        </p>
                        {item.note && <p className="mt-2 border-l-2 border-stone-200 pl-3 text-sm text-stone-700">{item.note}</p>}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ol>
          )}

          {failed && <Notice tone="error">{failed}</Notice>}
          {cursor && (
            <div className="flex justify-center">
              <StudioButton variant="secondary" onClick={loadMore} disabled={loading}>{loading ? "A carregar…" : "Ver mais"}</StudioButton>
            </div>
          )}
        </div>
      )}
    </StudioPage>
  );
}
