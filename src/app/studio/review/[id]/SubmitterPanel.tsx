"use client";

import { useState } from "react";
import { AlertTriangle, Ban, Clock } from "lucide-react";
import { toast } from "sonner";

import { Card } from "@/components/music/SongDetails";
import { StudioButton } from "@/components/music/SongStudio";
import { useSession } from "@/hooks/useClerkSession";
import { ModerationDialog, type ModerationAction } from "./ModerationDialog";
import { ModerationHistoryDialog, type ModerationEntry } from "./ModerationHistoryDialog";
import type { Submission } from "./useSubmissionReview";

/** Who sent the song, and the moderation actions available for them. */
export function SubmitterPanel({ submission }: { submission: Submission }) {
  const { data: session } = useSession();
  const [action, setAction] = useState<ModerationAction | null>(null);
  const [history, setHistory] = useState<ModerationEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const submitter = submission.submitter;

  const openHistory = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/users/${submission.submitterId}/moderation-history`);
      if (!response.ok) throw new Error();
      setHistory((await response.json()).history || []);
    } catch {
      toast.error("Erro ao carregar histórico de moderação");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Quem enviou">
      <div className="text-sm">
        <p className="font-medium text-stone-900">{submitter?.name || "Nome não disponível"}</p>
        <p className="break-all text-stone-500">{submitter?.email || "Email não disponível"}</p>
        <p className="mt-1 text-xs uppercase tracking-widest text-stone-500">{submitter?.role || "USER"}</p>
      </div>
      <div className="grid gap-2">
        <StudioButton variant="secondary" onClick={openHistory} busy={loading}>
          <Clock className="h-4 w-4" aria-hidden="true" /> Histórico de moderação
        </StudioButton>
        <StudioButton variant="secondary" onClick={() => setAction("WARN")}>
          <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Advertir
        </StudioButton>
        {/* Reviewers may only warn; the server enforces it. */}
        {session?.user?.role === "ADMIN" && (
          <StudioButton variant="danger" onClick={() => setAction("BAN")}>
            <Ban className="h-4 w-4" aria-hidden="true" /> Banir
          </StudioButton>
        )}
      </div>
      <ModerationDialog action={action} userId={submission.submitterId} onClose={() => setAction(null)} />
      <ModerationHistoryDialog entries={history} name={submitter?.name} onClose={() => setHistory(null)} />
    </Card>
  );
}
