"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, Save } from "lucide-react";

import { SongComposer } from "@/components/music/SongComposer";
import { Card, SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { missingFields } from "@/components/music/song-form";
import { useUnsavedGuard } from "@/components/music/useDraft";
import { FileManager } from "@/components/FileManager";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SongType } from "@/lib/constants";
import { useEditableSong } from "./useEditableSong";

export default function EditMusicPage() {
  const songId = useParams().id as string;
  const { song, slug, saving, dirty, loading, update, revert, save } = useEditableSong(songId);
  useUnsavedGuard(dirty);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (dirty && !saving) void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading) return <StudioLoading label="A carregar a música…" />;

  return (
    <SongStudio
      eyebrow="Admin · Editar cântico"
      back={{ href: "/admin/dashboard/musics", label: "Músicas" }}
      title={song.title}
      author={song.author}
      onTitleChange={title => update({ title })}
      onAuthorChange={author => update({ author })}
      missing={missingFields(song).filter(field => field !== "letra")}
      note={dirty ? "Alterações por guardar (Ctrl+S)" : "Tudo guardado"}
      sidebar={
        <SongDetails value={song} onChange={update}>
          <Card title="Avançado">
            <div className="space-y-1.5">
              <Label htmlFor="song-key">Tom original</Label>
              <Input id="song-key" className="h-11" value={song.keyOriginal} placeholder="C, Am, F#m" onChange={event => update({ keyOriginal: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="song-media">URL de áudio (sistema antigo)</Label>
              <Input id="song-media" className="h-11" value={song.mediaUrl} onChange={event => update({ mediaUrl: event.target.value })} />
              <p className="text-xs text-stone-500">Prefere carregar o ficheiro em “Ficheiros”.</p>
            </div>
          </Card>
        </SongDetails>
      }
      actions={
        <>
          {slug && (
            <Link href={`/musics/${slug}`} target="_blank" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-stone-600 hover:text-stone-900">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver cântico
            </Link>
          )}
          <StudioButton variant="secondary" onClick={revert} disabled={!dirty || saving}>Repor</StudioButton>
          <StudioButton onClick={save} busy={saving} disabled={!dirty}>
            <Save className="h-4 w-4" aria-hidden="true" /> Guardar
          </StudioButton>
        </>
      }
    >
      {song.type === SongType.ACORDES && <SongComposer value={song.markdown} onChange={markdown => update({ markdown })} />}
      <Card title={song.type === SongType.PARTITURA ? "Partituras (PDF)" : "Ficheiros (PDF e MP3)"}>
        <p className="text-sm text-stone-500">Os ficheiros são guardados de imediato, sem precisar de “Guardar”.</p>
        <FileManager mode="edit" songId={songId} maxPdfs={30} maxAudios={10} />
      </Card>
    </SongStudio>
  );
}
