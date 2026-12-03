"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, ExternalLink, Pencil, XCircle } from "lucide-react";
import { toast } from "sonner";

import { shiftKeyName } from "@/lib/music";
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
  useUnsavedGuard(corrected !== null);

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
      reload();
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
        {corrected.type === SongType.ACORDES && <SongComposer value={corrected.markdown} song={corrected} onChange={markdown => update({ markdown })} onTransposed={semitones => update({ keyOriginal: shiftKeyName(corrected.keyOriginal, semitones) })} />}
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
        <div className={`${surface} sticky bottom-3 z-20 flex flex-wrap justify-end gap-2 p-3 shadow-sm`}>
          {data.mine && (
            <StudioButton variant="secondary" className="mr-auto" onClick={() => decide({ action: "withdraw" }, "Sugestão retirada")} disabled={busy}>Retirar sugestão</StudioButton>
          )}
          {data.canReview && (
            <>
              <StudioButton variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
                <XCircle className="h-4 w-4" aria-hidden="true" /> Rejeitar
              </StudioButton>
              <StudioButton variant="secondary" onClick={() => setCorrected(data.merge.merged)} disabled={busy}>
                <Pencil className="h-4 w-4" aria-hidden="true" /> Corrigir antes de aceitar
              </StudioButton>
              <StudioButton onClick={accept} busy={busy} disabled={conflicts.length > 0}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Aceitar e publicar
              </StudioButton>
            </>
          )}
        </div>
      )}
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
