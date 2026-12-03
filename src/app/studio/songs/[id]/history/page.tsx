"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowUpRight, ChevronDown, GitPullRequest, History as HistoryIcon, PenLine, RotateCcw, Sparkles, Webhook } from "lucide-react";
import { toast } from "sonner";

import { PersonAvatar } from "@/components/Contributors";
import { StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { EmptyState, StudioPage } from "@/components/studio/kit";
import { formatDate, Notice } from "@/components/studio/Notice";
import { StateDiff } from "@/components/studio/StateDiff";
import { requestJson, useJson } from "@/components/studio/useJson";
import { Badge } from "@/components/ui/badge";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { diffLines } from "@/lib/studio/diff";
import type { RevisionOrigin } from "@/lib/studio/history";
import { changedFields, FIELD_LABELS, stateHash, type SongState } from "@/lib/studio/song-state";

const ORIGINS: Record<RevisionOrigin, { label: string; icon: typeof PenLine }> = {
  original: { label: "Publicação original", icon: Sparkles },
  edit: { label: "Edição", icon: PenLine },
  suggestion: { label: "Sugestão aceite", icon: GitPullRequest },
  restore: { label: "Versão reposta", icon: RotateCcw },
  api: { label: "Integração externa", icon: Webhook },
  external: { label: "Alteração fora do Studio", icon: HistoryIcon },
};

interface Entry {
  id: string;
  number: number;
  origin: RevisionOrigin;
  note: string | null;
  createdAt: string;
  editorName: string | null;
  editorImage: string | null;
  approverName: string | null;
  snapshot: SongState;
}

interface History {
  available: boolean;
  canRestore: boolean;
  song: { id: string; slug: string | null; title: string; hash: string };
  revisions: Entry[];
}

const relative = new Intl.RelativeTimeFormat("pt-PT", { numeric: "auto" });
const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];

function ago(value: string) {
  const seconds = (new Date(value).getTime() - Date.now()) / 1000;
  const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? ["minute", 60];
  return relative.format(Math.round(seconds / size), unit);
}

const line = "absolute bottom-0 left-5 top-0 w-px bg-stone-200";

const month = (value: string) => new Date(value).toLocaleDateString("pt-PT", { month: "long", year: "numeric" });

/** "Letra +3 −1", "Capo", … for the chips on each version. */
function summary(before: SongState | undefined, after: SongState) {
  if (!before) return [];
  return changedFields(before, after).map(field => {
    if (field !== "markdown") return FIELD_LABELS[field];
    const lines = diffLines(before.markdown, after.markdown);
    const added = lines.filter(line => line.kind === "added").length;
    const removed = lines.filter(line => line.kind === "removed").length;
    return `Letra ${added ? `+${added}` : ""}${added && removed ? " " : ""}${removed ? `−${removed}` : ""}`.trim();
  });
}

export default function SongHistoryPage() {
  const songId = useParams().id as string;
  const url = `/api/studio/songs/${songId}/history`;
  const { data, error, reload } = useJson<History>(url);
  const [open, setOpen] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="mx-auto w-full max-w-screen-md px-5 py-10"><Notice tone="error">{error}</Notice></div>;
  if (!data) return <StudioLoading label="A carregar o histórico…" />;

  const restore = async () => {
    const entry = restoring;
    setRestoring(null);
    if (!entry) return;
    setBusy(true);
    try {
      await requestJson(url, { method: "POST", body: { revisionId: entry.id, expectedHash: data.song.hash } });
      toast.success(`Versão ${entry.number} reposta`);
      reload();
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : "Não foi possível repor a versão");
      reload();
    } finally {
      setBusy(false);
    }
  };

  const revisions = data.revisions;
  const count = revisions.length;

  return (
    <StudioPage
      title={data.song.title}
      description={count ? `Histórico de versões · ${count} ${count === 1 ? "versão" : "versões"}` : "Histórico de versões"}
      back={data.song.slug ? { href: `/musics/${data.song.slug}`, label: "Cântico" } : { href: "/studio", label: "Studio" }}
      actions={
        <Link href={`/studio/songs/${data.song.id}`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-stone-900 px-4 text-sm font-medium text-white hover:bg-rose-700">
          <PenLine className="h-4 w-4" aria-hidden="true" /> Abrir no Studio
        </Link>
      }
    >
      {!data.available ? (
        <Notice tone="warning">O histórico ainda não está disponível: falta aplicar a migração da base de dados.</Notice>
      ) : !count ? (
        <EmptyState icon={HistoryIcon} title="Ainda sem história">A versão atual fica guardada na primeira alteração.</EmptyState>
      ) : (
        <ol className="relative mx-auto max-w-3xl">
          {revisions.map((entry, index) => {
            const previous = revisions[index + 1];
            const origin = ORIGINS[entry.origin];
            const current = stateHash(entry.snapshot) === data.song.hash;
            const expanded = open === entry.id;
            const changes = summary(previous?.snapshot, entry.snapshot);
            const newMonth = index === 0 || month(revisions[index - 1].createdAt) !== month(entry.createdAt);
            return (
              <li key={entry.id}>
                {newMonth && (
                  <div className="relative pb-4 pl-14">
                    {index > 0 && <span aria-hidden="true" className={line} />}
                    <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">{month(entry.createdAt)}</p>
                  </div>
                )}
                <div className="relative flex gap-4 pb-6">
                  {/* One line from the newest picture to the oldest, month names included. */}
                  {count > 1 && <span aria-hidden="true" className={`${line} ${index === 0 ? "!top-5" : ""} ${index === count - 1 ? "!bottom-auto h-5" : ""}`} />}
                  <div className="relative shrink-0 self-start">
                    <PersonAvatar name={entry.editorName} image={entry.editorImage} className={`h-10 w-10 text-xs ${current ? "ring-2 ring-rose-600 ring-offset-2 ring-offset-card" : ""}`} />
                    <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-stone-200 bg-white">
                      <origin.icon className="h-3 w-3 text-rose-600" aria-hidden="true" />
                    </span>
                  </div>

                  <article className={`min-w-0 flex-1 rounded-xl border bg-white p-4 ${current ? "border-rose-200" : "border-stone-200"}`}>
                    <header className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="flex flex-wrap items-center gap-2 font-semibold text-stone-900">
                          Versão {entry.number}
                          {current && <Badge variant="outline" className="border-rose-200 text-rose-700">Atual</Badge>}
                        </h2>
                        <p className="text-sm text-stone-500">
                          {origin.label}{entry.editorName ? ` por ${entry.editorName}` : ""}
                          {entry.approverName && entry.approverName !== entry.editorName ? `, aceite por ${entry.approverName}` : ""}
                          {" · "}<time dateTime={entry.createdAt} title={formatDate(entry.createdAt)}>{ago(entry.createdAt)}</time>
                        </p>
                      </div>
                      {data.canRestore && !current && (
                        <StudioButton variant="secondary" className="min-h-9 !px-3 text-xs" onClick={() => setRestoring(entry)} disabled={busy}>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Repor
                        </StudioButton>
                      )}
                    </header>

                    {entry.note && <p className="mt-3 border-l-2 border-stone-200 pl-3 text-sm text-stone-700">{entry.note}</p>}

                    {changes.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="O que mudou">
                        {changes.map(change => <li key={change} className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-700">{change}</li>)}
                      </ul>
                    )}

                    {(previous || entry.snapshot.markdown) && (
                      <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : entry.id)} className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900">
                        <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                        {previous ? "Ver alterações" : "Ver esta versão"}
                      </button>
                    )}
                    {expanded && (
                      <div className="mt-3">
                        {previous
                          ? <StateDiff before={previous.snapshot} after={entry.snapshot} />
                          : <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-stone-50 p-4 font-mono text-sm leading-6 text-stone-700">{entry.snapshot.markdown}</pre>}
                      </div>
                    )}
                  </article>
                </div>
              </li>
            );
          })}
          {data.song.slug && (
            <li className="ml-14">
              <Link href={`/musics/${data.song.slug}`} prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900">
                Ver o cântico publicado <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </li>
          )}
        </ol>
      )}
      <ConfirmationDialog
        isOpen={restoring !== null}
        onClose={() => setRestoring(null)}
        onConfirm={restore}
        title={`Repor a versão ${restoring?.number}?`}
        description="O cântico volta a ficar como nesta versão. A versão atual continua no histórico."
        confirmText="Repor"
      />
    </StudioPage>
  );
}
