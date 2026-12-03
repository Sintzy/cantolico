"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { emptySongForm, type SongFormValue } from "@/components/music/song-form";
import { SongType } from "@/lib/constants";
import { savedLyrics } from "@/lib/music";

export interface Submission {
  id: string;
  status: string;
  submitterId: number;
  submitter?: { name: string | null; email: string | null; role: string | null } | null;
}

type FileDescriptions = Record<string, { description: string; fileName: string }>;

/** Loads a submission for review, and approves or rejects it. */
export function useSubmissionReview(submissionId: string) {
  const router = useRouter();
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [song, setSong] = useState<SongFormValue>(() => emptySongForm());
  const [loaded, setLoaded] = useState<SongFormValue | null>(null);
  const [fileDescriptions, setFileDescriptions] = useState<FileDescriptions>({});
  const [approving, setApproving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/submission/${submissionId}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Submissão não encontrada");
        const data = await response.json();
        const form: SongFormValue = {
          title: data.title || "",
          author: data.author || "",
          type: data.type || SongType.ACORDES,
          instrument: data.mainInstrument || "",
          capo: data.capo || 0,
          moments: data.moment || [],
          tags: data.tags || [],
          markdown: data.tempText || "",
          youtubeLink: data.youtubeLink || "",
          spotifyLink: data.spotifyLink || "",
        };
        setSubmission(data);
        setSong(form);
        setLoaded(form);
      })
      .catch(error => {
        if (error.name === "AbortError") return;
        toast.error(error.message || "Erro ao carregar submissão");
        router.push("/studio/review");
      });
    return () => controller.abort();
  }, [submissionId, router]);

  // Keyed by the storage file name; the original name travels with the description.
  const describeFile = useCallback((storageName: string, description: string, fileName: string) => {
    setFileDescriptions(current => ({ ...current, [storageName]: { description, fileName } }));
  }, []);

  const approve = async () => {
    const data = new FormData();
    data.append("title", song.title);
    data.append("author", song.author);
    // A score has no text.
    if (song.type === SongType.ACORDES) data.append("markdown", savedLyrics(song.markdown));
    data.append("spotifyLink", song.spotifyLink);
    data.append("youtubeLink", song.youtubeLink);
    data.append("instrument", song.instrument);
    data.append("capo", String(song.capo));
    data.append("moments", JSON.stringify(song.moments));
    data.append("tags", `{${song.tags.join(",")}}`);
    data.append("fileDescriptions", JSON.stringify(fileDescriptions));

    setApproving(true);
    try {
      const response = await fetch(`/api/admin/submission/${submissionId}/approve`, { method: "POST", body: data });
      if (!response.ok) throw new Error((await response.json()).error || "Erro ao aprovar submissão");
      setDone(true);
      toast.success("Submissão aprovada com sucesso!");
      router.push("/studio/review");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro de ligação ao aprovar submissão");
    } finally {
      setApproving(false);
    }
  };

  /** Throws on failure so the confirmation dialog stays open. */
  const reject = async (rejectionReason: string) => {
    if (!rejectionReason.trim()) return void toast.error("Motivo da rejeição é obrigatório");
    try {
      const response = await fetch(`/api/admin/submission/${submissionId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rejectionReason }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Erro interno do servidor");
      setDone(true);
      toast.success("Submissão rejeitada com sucesso");
      router.push("/studio/review");
    } catch (error) {
      toast.error(`Erro ao rejeitar: ${error instanceof Error ? error.message : "erro de ligação"}`);
      throw error;
    }
  };

  return {
    submission, song, approving, approve, reject, describeFile,
    dirty: !done && loaded !== null && JSON.stringify(song) !== JSON.stringify(loaded),
    update: (patch: Partial<SongFormValue>) => setSong(current => ({ ...current, ...patch })),
  };
}
