"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { requestJson, useJson } from "@/components/studio/useJson";
import { savedLyrics } from "@/lib/music";
import { changedFields, type SongState } from "@/lib/studio/song-state";

interface Loaded {
  slug: string | null;
  state: SongState;
  hash: string;
  canPublish: boolean;
  hasAudio?: boolean;
}

/** Loads a published song and either publishes the edits or sends them as a suggestion. */
export function useStudioSong(songId: string) {
  const router = useRouter();
  const { data, error, setData } = useJson<Loaded>(`/api/studio/songs/${songId}`);
  const [song, setSong] = useState<SongState | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => { if (data) setSong(current => current ?? data.state); }, [data]);

  const canPublish = data?.canPublish ?? false;
  useEffect(() => {
    if (!data || data.canPublish) return;
    requestJson<{ available: boolean }>("/api/studio/suggestions?mine=1")
      .then(result => setUnavailable(!result.available))
      .catch(() => {});
  }, [data]);

  const dirty = !sent && Boolean(data && song) && changedFields(data!.state, song!).length > 0;

  const submit = async () => {
    if (!data || !song) return;
    setSaving(true);
    const state = { ...song, markdown: savedLyrics(song.markdown, data.state.markdown) };
    try {
      if (data.canPublish) {
        const saved = await requestJson<Loaded>(`/api/studio/songs/${songId}`, {
          method: "PUT",
          body: { ...state, expectedHash: data.hash, changeNote: note },
        });
        setData(saved);
        setSong(saved.state);
        setNote("");
        toast.success("Cântico atualizado");
      } else {
        const created = await requestJson<{ id: string }>("/api/studio/suggestions", {
          method: "POST",
          body: { songId, state, note },
        });
        setSent(true);
        toast.success("Sugestão enviada. Obrigado!");
        router.push(`/studio/suggestions/${created.id}`);
      }
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : "Erro ao guardar");
    } finally {
      setSaving(false);
    }
  };

  return {
    song, note, setNote, saving, dirty, canPublish, error, submit,
    slug: data?.slug ?? null,
    stored: data?.state.markdown,
    hasAudio: data?.hasAudio ?? false,
    blocked: !canPublish && unavailable ? "As sugestões ainda não estão disponíveis." : null,
    update: (patch: Partial<SongState>) => setSong(current => current && { ...current, ...patch }),
    revert: () => data && setSong(data.state),
  };
}
