"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";

import { SongComposer } from "@/components/music/SongComposer";
import { Card, SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { missingFields } from "@/components/music/song-form";
import { useUnsavedGuard } from "@/components/music/useDraft";
import { MediaManager } from "@/components/media";
import { Badge } from "@/components/ui/badge";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { SongType } from "@/lib/constants";
import { SubmitterPanel } from "./SubmitterPanel";
import { useSubmissionReview } from "./useSubmissionReview";

const STATUS: Record<string, string> = { PENDING: "Pendente", APPROVED: "Aprovada", REJECTED: "Rejeitada" };

export default function ReviewSubmissionPage() {
  const submissionId = useParams().id as string;
  const { submission, song, approving, approve, reject, describeFile, dirty, update } = useSubmissionReview(submissionId);
  const [rejecting, setRejecting] = useState(false);
  useUnsavedGuard(dirty);

  if (!submission) return <StudioLoading label="A carregar a submissão…" />;

  const pending = submission.status === "PENDING";
  const missing = missingFields(song);

  return (
    <SongStudio
      eyebrow="Revisão de submissão"
      back={{ href: "/studio/review", label: "Submissões" }}
      title={song.title}
      author={song.author}
      onTitleChange={title => update({ title })}
      onAuthorChange={author => update({ author })}
      badges={<Badge variant={pending ? "outline" : "secondary"}>{STATUS[submission.status] ?? submission.status}</Badge>}
      missing={missing}
      note={pending ? (dirty ? "As tuas correções são publicadas ao aprovar" : undefined) : "Esta submissão já foi tratada"}
      sidebar={
        <>
          <SubmitterPanel submission={submission} />
          <SongDetails value={song} onChange={update} lockType />
        </>
      }
      actions={
        <>
          <StudioButton variant="danger" onClick={() => setRejecting(true)} disabled={!pending || approving}>
            <XCircle className="h-4 w-4" aria-hidden="true" /> Rejeitar
          </StudioButton>
          <StudioButton onClick={approve} busy={approving} disabled={!pending || missing.length > 0}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Aprovar e publicar
          </StudioButton>
        </>
      }
    >
      {song.type === SongType.ACORDES && <SongComposer value={song.markdown} song={song} onChange={markdown => update({ markdown })} />}
      <Card title="Ficheiros enviados">
        <MediaManager submissionId={submissionId} onDescriptionChange={describeFile} />
      </Card>
      <ConfirmationDialog
        isOpen={rejecting}
        onClose={() => setRejecting(false)}
        onConfirm={reject}
        title="Rejeitar música"
        description="Tens a certeza de que queres rejeitar esta submissão? Indica o motivo ao utilizador."
        confirmText="Rejeitar"
        cancelText="Cancelar"
        requireReason
        reasonLabel="Motivo da rejeição"
        reasonPlaceholder="Explica o motivo da rejeição…"
      />
    </SongStudio>
  );
}
