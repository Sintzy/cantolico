"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Search, XCircle } from "lucide-react";
import { toast } from "sonner";

import { StudioButton } from "@/components/music/SongStudio";
import { EmptyState, SongIcon, StudioPage, surface, Tabs } from "@/components/studio/kit";
import { formatDate, Notice } from "@/components/studio/Notice";
import { SuggestionList } from "@/components/studio/SuggestionList";
import { requestJson, useJson } from "@/components/studio/useJson";
import { Badge } from "@/components/ui/badge";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Instrument, InstrumentLabels } from "@/lib/constants";

type Status = "PENDING" | "APPROVED" | "REJECTED";

interface Submission {
  id: string;
  title: string;
  mainInstrument: Instrument;
  tags: string[] | null;
  status: Status;
  createdAt: string;
  submitter: { name: string | null; email: string } | null;
}

interface Page { submissions: Submission[]; totalPages: number; total: number }

const API = "/api/admin/submissions";
const LABELS: Record<Status, string> = { PENDING: "Pendente", APPROVED: "Aprovada", REJECTED: "Rejeitada" };
const TABS = [
  { value: "PENDING", label: "Pendentes" },
  { value: "APPROVED", label: "Aprovadas" },
  { value: "REJECTED", label: "Rejeitadas" },
  { value: "all", label: "Todas" },
] as const;
type Tab = (typeof TABS)[number]["value"];
const SORTS = {
  newest: { label: "Mais recentes", query: "sortBy=createdAt&sortOrder=desc" },
  oldest: { label: "Mais antigas", query: "sortBy=createdAt&sortOrder=asc" },
  title: { label: "Título (A–Z)", query: "sortBy=title&sortOrder=asc" },
};

/** How many submissions are in one tab, read from the list's own total. */
function useCount(status: Tab) {
  return useJson<Page>(`${API}?limit=1${status === "all" ? "" : `&status=${status}`}`);
}

const SUGGESTION_TABS = [
  { value: "?status=PENDING", label: "Pendentes", empty: "Não há sugestões por tratar." },
  { value: "?status=ACCEPTED", label: "Aceites", empty: "Ainda não foi aceite nenhuma sugestão." },
  { value: "?status=REJECTED", label: "Rejeitadas", empty: "Não há sugestões rejeitadas." },
] as const;

function SuggestionQueue() {
  const [query, setQuery] = useState<(typeof SUGGESTION_TABS)[number]["value"]>("?status=PENDING");
  const current = SUGGESTION_TABS.find(tab => tab.value === query)!;
  return (
    <>
      <Tabs label="Estado" value={query} onChange={setQuery} options={SUGGESTION_TABS.map(({ value, label }) => ({ value, label }))} />
      <SuggestionList key={query} query={query} empty={current.empty} />
    </>
  );
}

type Queue = "canticos" | "sugestoes";

/** One review queue for the team: new songs and suggested changes. */
export default function ReviewPage() {
  const [queue, setQueue] = useState<Queue>("canticos");
  const pending = useCount("PENDING");
  const suggestions = useJson<{ available: boolean; suggestions: unknown[] }>("/api/studio/suggestions?status=PENDING");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "sugestoes") setQueue("sugestoes");
  }, []);
  const choose = (value: Queue) => {
    setQueue(value);
    window.history.replaceState(null, "", value === "sugestoes" ? "?tab=sugestoes" : window.location.pathname);
  };

  return (
    <StudioPage title="Revisão" description="Cânticos novos e alterações sugeridas pela comunidade.">
      <div role="tablist" aria-label="Fila de revisão" className="flex gap-6 border-b border-stone-200">
        {([["canticos", "Cânticos novos", pending.data?.total], ["sugestoes", "Sugestões", suggestions.data?.suggestions.length]] as const).map(([value, label, count]) => (
          <button key={value} type="button" role="tab" aria-selected={queue === value} onClick={() => choose(value)} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-stone-500 hover:text-stone-900 aria-selected:text-stone-900 aria-selected:shadow-[inset_0_-2px_0_var(--color-rose-700)]">
            {label}
            {count !== undefined && <span className="rounded-full bg-stone-100 px-2 text-xs tabular-nums text-stone-600">{count}</span>}
          </button>
        ))}
      </div>
      {queue === "canticos" ? <SubmissionQueue /> : <SuggestionQueue />}
    </StudioPage>
  );
}

function SubmissionQueue() {
  const [tab, setTab] = useState<Tab>("PENDING");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [instrument, setInstrument] = useState("all");
  const [sort, setSort] = useState<keyof typeof SORTS>("newest");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Submission | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(text.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  const filters = new URLSearchParams({ page: String(page), limit: "20" });
  if (tab !== "all") filters.set("status", tab);
  if (instrument !== "all") filters.set("instrument", instrument);
  if (search) filters.set("q", search);
  const list = useJson<Page>(`${API}?${filters}&${SORTS[sort].query}`);
  const counts = { PENDING: useCount("PENDING"), APPROVED: useCount("APPROVED"), REJECTED: useCount("REJECTED"), all: useCount("all") };

  const decide = async (submission: Submission, action: "instant-approve" | "reject", body: Record<string, unknown>, done: string) => {
    setBusy(submission.id);
    try {
      await requestJson(`/api/admin/submission/${submission.id}/${action}`, { method: "POST", body });
      toast.success(done);
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : "Não foi possível concluir");
    } finally {
      setBusy(null);
      list.reload();
      Object.values(counts).forEach(count => count.reload());
    }
  };

  const choose = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(1); };
  const rows = list.data?.submissions;

  return (
    <>
      <Tabs label="Estado" value={tab} onChange={choose(setTab)} options={TABS.map(option => ({ ...option, count: counts[option.value].data?.total }))} />

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <Input type="search" aria-label="Pesquisar submissões" placeholder="Pesquisar por título ou tag…" value={text} onChange={event => setText(event.target.value)} className="h-11 pl-9" />
        </div>
        <Select value={instrument} onValueChange={choose(setInstrument)}>
          <SelectTrigger aria-label="Instrumento" className="h-11 w-full sm:w-60"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os instrumentos</SelectItem>
            {Object.values(Instrument).map(value => <SelectItem key={value} value={value}>{InstrumentLabels[value]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={choose(value => setSort(value as keyof typeof SORTS))}>
          <SelectTrigger aria-label="Ordenar por" className="h-11 w-full sm:w-52"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(SORTS).map(([value, option]) => <SelectItem key={value} value={value}>{option.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {list.error ? (
        <Notice tone="error">{list.error} <button type="button" className="underline" onClick={list.reload}>Tentar novamente</button></Notice>
      ) : !rows ? (
        <div role="status" className={`${surface} h-24 animate-pulse`}><span className="sr-only">A carregar submissões…</span></div>
      ) : rows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title={tab === "PENDING" && !search ? "Está tudo revisto" : "Nada encontrado"}>
          {tab === "PENDING" && !search ? "Quando alguém enviar um cântico, aparece aqui." : "Muda a pesquisa ou os filtros."}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {rows.map(item => (
            <li key={item.id} className={`${surface} relative flex flex-wrap items-center gap-4 p-4 transition-shadow hover:shadow-sm`}>
              <SongIcon />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/studio/review/${item.id}`} prefetch={false} className="font-semibold text-stone-900 after:absolute after:inset-0 after:rounded-xl hover:text-rose-700">{item.title}</Link>
                  <Badge variant={item.status === "PENDING" ? "outline" : "secondary"}>{LABELS[item.status]}</Badge>
                </div>
                <p className="truncate text-sm text-stone-500">{item.submitter?.name || item.submitter?.email || "Conta removida"} · {InstrumentLabels[item.mainInstrument] ?? item.mainInstrument}</p>
                <p className="truncate text-xs text-stone-500">{formatDate(item.createdAt)}{item.tags?.length ? ` · ${item.tags.slice(0, 3).map(tag => `#${tag}`).join(" ")}` : ""}</p>
              </div>
              {item.status === "PENDING" && (
                <div className="relative ml-auto flex gap-2">
                  <StudioButton variant="danger" className="min-w-11 !px-3" aria-label={`Rejeitar ${item.title}`} title="Rejeitar" onClick={() => setRejecting(item)} disabled={busy === item.id}>
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                  </StudioButton>
                  <StudioButton aria-label={`Aprovar ${item.title}`} onClick={() => decide(item, "instant-approve", {}, "Submissão aprovada")} busy={busy === item.id}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Aprovar
                  </StudioButton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {list.data && list.data.totalPages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-center gap-3">
          <StudioButton variant="secondary" className="min-w-11 !px-3" aria-label="Página anterior" onClick={() => setPage(page - 1)} disabled={page <= 1}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></StudioButton>
          <span className="text-sm tabular-nums text-stone-600">Página {page} de {list.data.totalPages}</span>
          <StudioButton variant="secondary" className="min-w-11 !px-3" aria-label="Página seguinte" onClick={() => setPage(page + 1)} disabled={page >= list.data.totalPages}><ChevronRight className="h-4 w-4" aria-hidden="true" /></StudioButton>
        </nav>
      )}

      <ConfirmationDialog
        isOpen={rejecting !== null}
        onClose={() => setRejecting(null)}
        onConfirm={reason => {
          const target = rejecting;
          setRejecting(null);
          if (target) void decide(target, "reject", { rejectionReason: reason }, "Submissão rejeitada");
        }}
        title="Rejeitar submissão"
        description="Tens a certeza? Indica o motivo a quem enviou."
        confirmText="Rejeitar"
        requireReason
        reasonLabel="Motivo da rejeição"
        reasonPlaceholder="Explica o motivo da rejeição…"
      />
    </>
  );
}
