"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, Pencil, XCircle } from "lucide-react";
import { toast } from "sonner";

import { SongComposer } from "@/components/music/SongComposer";
import { SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { useUnsavedGuard } from "@/components/music/useDraft";
import { Initials, StudioPage, surface } from "@/components/studio/kit";
import { Badge } from "@/components/ui/badge";
import { formatDate, Notice } from "@/components/studio/Notice";
import { StateDiff } from "@/components/studio/StateDiff";
import { STATUS_LABELS } from "@/components/studio/SuggestionList";
import { requestJson, useJson } from "@/components/studio/useJson";
import { useShortcuts } from "@/components/studio/useShortcuts";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { SongType } from "@/lib/constants";
import type { Merge, SongState } from "@/lib/studio/song-state";
import type { SuggestionStatus } from "@/lib/studio/suggestions";

interface View {
  status: SuggestionStatus;
  note: string | null;
  reviewNote: string | null;
  createdAt: string;
  authorName: string | null;
  reviewerName: string | null;
  mine: boolean;
  canReview: boolean;
  song: { id: string; slug: string | null; state: SongState; hash: string };
  base: SongState;
  proposed: SongState;
  merge: Merge;
}

export default function SuggestionPage() {
  const id = useParams().id as string;
  const url = `/api/studio/suggestions/${id}`;
  const { data, error, reload } = useJson<View>(url);
  const [corrected, setCorrected] = useState<SongState | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();
  const queue = useJson<{ suggestions: Array<{ id: string }> }>("/api/studio/suggestions?status=PENDING");
  useUnsavedGuard(corrected !== null);

  // The pending queue, so a reviewer can go through it without returning to the list.
  const waiting = data?.canReview ? queue.data?.suggestions.map(item => item.id) ?? [] : [];
  const position = waiting.indexOf(id);
  const neighbour = (step: 1 | -1) => (position < 0 ? (step === 1 ? waiting[0] : undefined) : waiting[position + step]);
  const go = (target: string | undefined) => { if (target) router.push(`/studio/suggestions/${target}`); };

  const reviewing = Boolean(data?.canReview && data.status === "PENDING" && !corrected && !busy);
  useShortcuts({
    a: reviewing && !data?.merge.conflicts.length ? () => setConfirming(true) : undefined,
    e: reviewing ? () => setCorrected(data!.merge.merged) : undefined,
    r: reviewing ? () => setRejecting(true) : undefined,
    j: !corrected && neighbour(1) ? () => go(neighbour(1)) : undefined,
    k: !corrected && neighbour(-1) ? () => go(neighbour(-1)) : undefined,
  });

  if (error) return <div className="mx-auto w-full max-w-screen-md px-5 py-10"><Notice tone="error">{error} <Link href="/studio/suggestions" className="underline">Voltar às sugestões</Link></Notice></div>;
  if (!data) return <StudioLoading label="A carregar a sugestão…" />;

  const pending = data.status === "PENDING";
  const conflicts = pending ? data.merge.conflicts : [];

  const decide = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await requestJson(url, { method: "POST", body });
      toast.success(done);
      setCorrected(null);
      // On to the next one waiting, if there is one.
      const next = body.action === "withdraw" ? undefined : neighbour(1) ?? neighbour(-1);
      if (next) go(next);
      else { reload(); queue.reload(); }
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : "Não foi possível concluir");
      reload();
    } finally {
      setBusy(false);
    }
  };

  const accept = () => decide(
    { action: "accept", expectedHash: data.song.hash, state: corrected ?? undefined },
    "Sugestão publicada",
  );

  if (corrected) {
    const update = (patch: Partial<SongState>) => setCorrected(current => current && { ...current, ...patch });
    return (
      <SongStudio
        eyebrow="Corrigir sugestão"
        back={{ href: "/studio/suggestions", label: data.canReview ? "Revisão" : "Os meus" }}
        title={corrected.title}
        author={corrected.author}
        onTitleChange={title => update({ title })}
        onAuthorChange={author => update({ author })}
        missing={corrected.title.trim() ? [] : ["título"]}
        note={conflicts.length ? "Confirma os campos que mudaram entretanto" : "Publicas a tua versão corrigida"}
        sidebar={<SongDetails value={corrected} onChange={update} lockType />}
        actions={
          <>
            <StudioButton variant="secondary" onClick={() => setCorrected(null)} disabled={busy}>Cancelar</StudioButton>
            <StudioButton onClick={accept} busy={busy} disabled={!corrected.title.trim()}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Aceitar e publicar
            </StudioButton>
          </>
        }
      >
        {corrected.type === SongType.ACORDES && <SongComposer value={corrected.markdown} song={corrected} onChange={markdown => update({ markdown })} />}
      </SongStudio>
    );
  }

  return (
    <StudioPage
      title={data.song.state.title}
      back={{ href: "/studio/suggestions", label: data.canReview ? "Revisão" : "Os meus" }}
      actions={data.song.slug && (
        <Link href={`/musics/${data.song.slug}`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-medium text-stone-700 hover:bg-stone-50">
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver cântico
        </Link>
      )}
    >
      {waiting.length > 0 && (
        <nav aria-label="Fila de sugestões" className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StudioButton variant="secondary" className="min-w-11 !px-3" aria-label="Sugestão anterior (K)" onClick={() => go(neighbour(-1))} disabled={!neighbour(-1)}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></StudioButton>
            <span className="text-sm tabular-nums text-stone-600">{position < 0 ? `${waiting.length} por tratar` : `${position + 1} de ${waiting.length}`}</span>
            <StudioButton variant="secondary" className="min-w-11 !px-3" aria-label="Sugestão seguinte (J)" onClick={() => go(neighbour(1))} disabled={!neighbour(1)}><ChevronRight className="h-4 w-4" aria-hidden="true" /></StudioButton>
          </div>
          <p className="text-xs text-stone-500 max-md:hidden">
            {([["A", "aceitar"], ["E", "corrigir"], ["R", "rejeitar"], ["J / K", "seguinte e anterior"]] as const).map(([key, label]) => (
              <span key={key} className="ml-3"><kbd className="rounded border border-stone-200 bg-white px-1.5 py-0.5 font-sans">{key}</kbd> {label}</span>
            ))}
          </p>
        </nav>
      )}
      <div className={`${surface} flex gap-4 p-5`}>
        <Initials name={data.authorName} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-stone-500"><span className="font-semibold text-stone-900">{data.authorName ?? "Conta removida"}</span> sugeriu · {formatDate(data.createdAt)}</p>
            <Badge variant={pending ? "outline" : "secondary"}>{STATUS_LABELS[data.status]}</Badge>
          </div>
          <p className="text-stone-700">{data.note ? `“${data.note}”` : "Sem explicação."}</p>
        </div>
      </div>
      {data.reviewNote && <Notice tone="warning">Resposta{data.reviewerName ? ` de ${data.reviewerName}` : ""}: {data.reviewNote}</Notice>}
      {conflicts.length > 0 && <Notice tone="warning">O cântico mudou desde que esta sugestão foi escrita, nos mesmos campos. Corrige antes de aceitar.</Notice>}

      <h2 className="text-sm font-semibold uppercase tracking-widest text-stone-500">{pending ? "O que passa a ser publicado" : "Alterações propostas"}</h2>
      <StateDiff before={pending ? data.song.state : data.base} after={pending ? data.merge.merged : data.proposed} conflicts={conflicts} />

      {pending && (data.canReview || data.mine) && (
        <div className={`${surface} sticky bottom-3 z-20 flex flex-wrap justify-end gap-2 p-3 shadow-sm max-sm:[&>button]:flex-1 max-sm:[&>button]:!px-2`}>
          {data.mine && (
            <StudioButton variant="secondary" className="mr-auto" onClick={() => decide({ action: "withdraw" }, "Sugestão retirada")} disabled={busy}>Retirar sugestão</StudioButton>
          )}
          {data.canReview && (
            <>
              <StudioButton variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
                <XCircle className="h-4 w-4 max-sm:hidden" aria-hidden="true" /> Rejeitar
              </StudioButton>
              <StudioButton variant="secondary" onClick={() => setCorrected(data.merge.merged)} disabled={busy}>
                <Pencil className="h-4 w-4 max-sm:hidden" aria-hidden="true" /> Corrigir <span className="max-sm:sr-only">antes de aceitar</span>
              </StudioButton>
              <StudioButton onClick={accept} busy={busy} disabled={conflicts.length > 0}>
                <CheckCircle2 className="h-4 w-4 max-sm:hidden" aria-hidden="true" /> Aceitar <span className="max-sm:sr-only">e publicar</span>
              </StudioButton>
            </>
          )}
        </div>
      )}
      <ConfirmationDialog
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => { setConfirming(false); void accept(); }}
        title="Aceitar e publicar?"
        description="A sugestão passa a ser a versão publicada deste cântico."
        confirmText="Aceitar e publicar"
        tone="primary"
      />
      <ConfirmationDialog
        isOpen={rejecting}
        onClose={() => setRejecting(false)}
        onConfirm={reason => { setRejecting(false); void decide({ action: "reject", reviewNote: reason }, "Sugestão rejeitada"); }}
        title="Rejeitar sugestão"
        description="Quem sugeriu vê o motivo no Studio."
        confirmText="Rejeitar"
        requireReason
        reasonLabel="Motivo"
        reasonPlaceholder="Explica porque não vai ser aplicada…"
      />
    </StudioPage>
  );
}
