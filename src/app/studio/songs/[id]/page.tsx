"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ExternalLink, History, RotateCcw, Save, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { QualityCard } from "@/components/music/QualityCard";
import { SongComposer } from "@/components/music/SongComposer";
import { Card, SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { useUnsavedGuard } from "@/components/music/useDraft";
import { FileManager } from "@/components/FileManager";
import { Notice } from "@/components/studio/Notice";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SongType } from "@/lib/constants";
import { useStudioSong } from "./useStudioSong";

const link = "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-3 text-sm text-stone-600 hover:text-stone-900";
/** On phones the secondary links keep only their icon, so the bar stays low. */
const linkText = "sr-only sm:not-sr-only";

/** One editor for everyone: staff publish, others send the same changes as a suggestion. */
export default function StudioSongPage() {
  const songId = useParams().id as string;
  const studio = useStudioSong(songId);
  const { song, dirty, saving, canPublish, update } = studio;
  useUnsavedGuard(dirty);
  const router = useRouter();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  /** Throwing keeps the dialog open, for instance when a Mass still uses the song. */
  const deleteSong = async () => {
    const response = await fetch("/api/admin/music", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ songId }),
    }).catch(() => null);
    if (!response?.ok) {
      const message = (await response?.json().catch(() => null))?.error || "Não foi possível apagar o cântico";
      toast.error(message);
      throw new Error(message);
    }
    toast.success("Cântico apagado");
    router.replace("/studio/library");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (canPublish && dirty && !saving) void studio.submit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (studio.error) return <div className="mx-auto w-full max-w-screen-md px-5 py-10"><Notice tone="error">{studio.error} <Link href="/studio" className="underline">Voltar ao Studio</Link></Notice></div>;
  if (!song) return <StudioLoading label="A carregar o cântico…" />;

  const missing = [
    ...(song.title.trim() ? [] : ["título"]),
    ...(song.moments.length ? [] : ["momento litúrgico"]),
  ];

  return (
    <SongStudio
      eyebrow={canPublish ? "Editar cântico" : "Sugerir alteração"}
      back={{ href: "/studio", label: "Studio" }}
      title={song.title}
      author={song.author}
      onTitleChange={title => update({ title })}
      onAuthorChange={author => update({ author })}
      missing={missing}
      note={canPublish ? (dirty ? "Alterações por guardar (Ctrl+S)" : "Tudo guardado") : "Nada muda até alguém da equipa aceitar"}
      sidebar={
        <>
          <QualityCard song={song} hasAudio={studio.hasAudio} />
          <Card title={canPublish ? "Nota da alteração" : "Explica a sugestão"}>
            <Label htmlFor="change-note" className="sr-only">Nota</Label>
            <Textarea id="change-note" rows={3} maxLength={1000} value={studio.note} onChange={event => studio.setNote(event.target.value)} placeholder={canPublish ? "O que mudaste? (opcional)" : "Ex.: o acorde da 2.ª estrofe está errado"} />
          </Card>
          <SongDetails value={song} onChange={update} lockType={!canPublish}>
            {canPublish && (
              <Card title="Avançado">
                <div className="space-y-1.5">
                  <Label htmlFor="song-media">URL de áudio (sistema antigo)</Label>
                  <Input id="song-media" className="h-11" value={song.mediaUrl} onChange={event => update({ mediaUrl: event.target.value })} />
                  <p className="text-xs text-stone-500">Prefere carregar o ficheiro em “Ficheiros”.</p>
                </div>
              </Card>
            )}
          </SongDetails>
          {canPublish && (
            <>
              <StudioButton variant="danger" className="w-full" onClick={() => setConfirmingDelete(true)} disabled={saving}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Apagar cântico
              </StudioButton>
              <ConfirmationDialog
                isOpen={confirmingDelete}
                onClose={() => setConfirmingDelete(false)}
                onConfirm={deleteSong}
                title="Apagar cântico"
                description={`"${song.title}" é apagado de vez, com o histórico e os ficheiros, e sai das playlists e dos favoritos. Não dá para recuperar.`}
                confirmText="Apagar"
              />
            </>
          )}
        </>
      }
      actions={
        <>
          <Link href={`/studio/songs/${songId}/history`} prefetch={false} className={link}><History className="h-4 w-4" aria-hidden="true" /> <span className={linkText}>Histórico</span></Link>
          {studio.slug && <Link href={`/musics/${studio.slug}`} target="_blank" prefetch={false} className={link}><ExternalLink className="h-4 w-4" aria-hidden="true" /> <span className={linkText}>Ver cântico</span></Link>}
          <StudioButton variant="secondary" className="min-w-11 !px-3" onClick={studio.revert} disabled={!dirty || saving}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> <span className={linkText}>Repor</span>
          </StudioButton>
          <StudioButton onClick={studio.submit} busy={saving} disabled={!dirty || missing.length > 0 || Boolean(studio.blocked)}>
            {canPublish ? <><Save className="h-4 w-4" aria-hidden="true" /> Guardar</> : <><Send className="h-4 w-4" aria-hidden="true" /> Enviar sugestão</>}
          </StudioButton>
        </>
      }
    >
      {!canPublish && studio.blocked && <Notice tone="warning">{studio.blocked}</Notice>}
      {song.type === SongType.ACORDES && <SongComposer value={song.markdown} onChange={markdown => update({ markdown })} />}
      {canPublish && (
        <Card title={song.type === SongType.PARTITURA ? "Partituras (PDF)" : "Ficheiros (PDF e MP3)"}>
          <p className="text-sm text-stone-500">Os ficheiros são guardados de imediato e não fazem parte do histórico de versões.</p>
          <FileManager mode="edit" songId={songId} maxPdfs={30} maxAudios={10} />
        </Card>
      )}
    </SongStudio>
  );
}
