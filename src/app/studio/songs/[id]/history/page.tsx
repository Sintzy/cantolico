"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { History as HistoryIcon, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { EmptyState, Initials, StudioPage, surface } from "@/components/studio/kit";
import { Badge } from "@/components/ui/badge";
import { formatDate, Notice } from "@/components/studio/Notice";
import { StateDiff } from "@/components/studio/StateDiff";
import { requestJson, useJson } from "@/components/studio/useJson";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import type { RevisionOrigin } from "@/lib/studio/history";
import { stateHash, type SongState } from "@/lib/studio/song-state";

const ORIGINS: Record<RevisionOrigin, string> = {
  original: "Publicação original",
  edit: "Edição",
  suggestion: "Sugestão aceite",
  restore: "Versão reposta",
  api: "Integração externa",
  external: "Alteração fora do Studio",
};

interface Entry {
  id: string;
  number: number;
  origin: RevisionOrigin;
  note: string | null;
  createdAt: string;
  editorName: string | null;
  approverName: string | null;
  snapshot: SongState;
}

interface History {
  available: boolean;
  canRestore: boolean;
  song: { id: string; slug: string | null; title: string; hash: string };
  revisions: Entry[];
}

export default function SongHistoryPage() {
  const songId = useParams().id as string;
  const url = `/api/studio/songs/${songId}/history`;
  const { data, error, reload } = useJson<History>(url);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="mx-auto w-full max-w-screen-md px-5 py-10"><Notice tone="error">{error}</Notice></div>;
  if (!data) return <StudioLoading label="A carregar o histórico…" />;

  const index = Math.max(0, data.revisions.findIndex(item => item.id === selected));
  const entry = data.revisions[index];
  const previous = data.revisions[index + 1];
  const isCurrent = entry && stateHash(entry.snapshot) === data.song.hash;

  const restore = async () => {
    setConfirming(false);
    setBusy(true);
    try {
      await requestJson(url, { method: "POST", body: { revisionId: entry.id, expectedHash: data.song.hash } });
      toast.success(`Versão ${entry.number} reposta`);
      setSelected(null);
      reload();
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : "Não foi possível repor a versão");
      reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <StudioPage title={data.song.title} description="Histórico de versões" back={{ href: `/studio/songs/${data.song.id}`, label: "Editor" }}>
      {!data.available ? (
        <Notice tone="warning">O histórico ainda não está disponível: falta aplicar a migração da base de dados.</Notice>
      ) : !entry ? (
        <EmptyState icon={HistoryIcon} title="Ainda sem história">A versão atual é guardada na primeira edição.</EmptyState>
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <ol className="max-h-96 overflow-y-auto pr-1 lg:max-h-none lg:w-80 lg:shrink-0">
            {data.revisions.map((item, position) => (
              <li key={item.id} className="relative pb-3">
                {position < data.revisions.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-8 top-12 w-px bg-stone-200" />}
                <button type="button" aria-pressed={item === entry} onClick={() => setSelected(item.id)} className={`${surface} flex w-full gap-3 p-3 text-left transition-shadow hover:shadow-sm aria-pressed:bg-stone-50 aria-pressed:ring-1 aria-pressed:ring-stone-900 dark:aria-pressed:ring-stone-400`}>
                  <Initials name={item.editorName} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-stone-900">Versão {item.number}</span>
                      {stateHash(item.snapshot) === data.song.hash && <Badge variant="secondary">Atual</Badge>}
                    </span>
                    <span className="block text-xs text-stone-600">{ORIGINS[item.origin]}{item.editorName ? ` · ${item.editorName}` : ""}</span>
                    <span className="block text-xs text-stone-500">{formatDate(item.createdAt)}</span>
                    {item.note && <span className="mt-1 block text-sm text-stone-600">“{item.note}”</span>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <div className="min-w-0 flex-1 space-y-4">
            <div className={`${surface} flex flex-wrap items-center justify-between gap-3 p-4`}>
              <p className="text-sm text-stone-600">
                {previous ? `Alterações da versão ${previous.number} para a ${entry.number}` : "Primeira versão guardada"}
                {entry.approverName ? ` · aprovada por ${entry.approverName}` : ""}
              </p>
              {data.canRestore && !isCurrent && (
                <StudioButton variant="secondary" onClick={() => setConfirming(true)} busy={busy}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" /> Repor esta versão
                </StudioButton>
              )}
            </div>
            {previous
              ? <StateDiff before={previous.snapshot} after={entry.snapshot} />
              : <pre className={`${surface} overflow-x-auto whitespace-pre-wrap p-5 font-mono text-sm leading-6 text-stone-700`}>{entry.snapshot.markdown || "Sem letra."}</pre>}
          </div>
        </div>
      )}
      <ConfirmationDialog
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={restore}
        title={`Repor a versão ${entry?.number}?`}
        description="O cântico volta a ficar como nesta versão. A versão atual continua no histórico."
        confirmText="Repor"
      />
    </StudioPage>
  );
}
