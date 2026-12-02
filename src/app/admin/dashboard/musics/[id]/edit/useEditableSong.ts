"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { emptySongForm, missingFields, type SongFormValue } from "@/components/music/song-form";
import { SongType } from "@/lib/constants";
import { formatTagsForPostgreSQL, parseTagsFromPostgreSQL } from "@/lib/utils";

export interface EditableSong extends SongFormValue {
  keyOriginal: string;
  mediaUrl: string;
}

const empty: EditableSong = { ...emptySongForm(), keyOriginal: "", mediaUrl: "" };

/** Loads one published song into the editor and saves it back. */
export function useEditableSong(songId: string) {
  const router = useRouter();
  const [song, setSong] = useState<EditableSong>(empty);
  const [saved, setSaved] = useState<EditableSong | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/music/${songId}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 404 ? "Música não encontrada" : "Erro ao carregar dados da música");
        const data = await response.json();
        const version = data.currentVersion ?? {};
        const loaded: EditableSong = {
          title: data.title ?? "",
          author: data.author ?? "",
          type: data.type ?? SongType.ACORDES,
          instrument: data.mainInstrument ?? "",
          capo: data.capo || 0,
          moments: Array.isArray(data.moments) ? data.moments : [],
          tags: parseTagsFromPostgreSQL(data.tags || []),
          markdown: version.sourceText ?? "",
          youtubeLink: version.youtubeLink ?? "",
          spotifyLink: version.spotifyLink ?? "",
          keyOriginal: version.keyOriginal ?? "",
          mediaUrl: version.mediaUrl ?? "",
        };
        setSlug(data.slug ?? null);
        setSong(loaded);
        setSaved(loaded);
      })
      .catch(error => {
        if (error.name === "AbortError") return;
        toast.error(error.message);
        router.push("/admin/dashboard/musics");
      });
    return () => controller.abort();
  }, [songId, router]);

  const dirty = saved !== null && JSON.stringify(song) !== JSON.stringify(saved);

  const save = async () => {
    const missing = missingFields(song).filter(field => field !== "letra");
    if (missing.length) return void toast.error(`Falta: ${missing.join(", ")}`);
    setSaving(true);
    try {
      const response = await fetch(`/api/admin/music/${songId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: song.title.trim(),
          type: song.type,
          mainInstrument: song.instrument,
          capo: song.capo > 0 ? song.capo : null,
          moments: song.moments,
          tags: formatTagsForPostgreSQL(song.tags),
          author: song.author.trim() || null,
          sourceText: song.markdown.trim(),
          keyOriginal: song.keyOriginal.trim(),
          mediaUrl: song.mediaUrl.trim(),
          spotifyLink: song.spotifyLink.trim(),
          youtubeLink: song.youtubeLink.trim(),
        }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Erro ao atualizar música");
      setSaved(song);
      toast.success("Música atualizada com sucesso!");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro de ligação ao atualizar música");
    } finally {
      setSaving(false);
    }
  };

  return {
    song, slug, saving, dirty,
    loading: saved === null,
    update: (patch: Partial<EditableSong>) => setSong(current => ({ ...current, ...patch })),
    revert: () => saved && setSong(saved),
    save,
  };
}
