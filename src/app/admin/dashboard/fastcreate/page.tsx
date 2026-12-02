"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { toast } from "sonner";

import { DraftBanner } from "@/components/music/DraftBanner";
import { SongComposer } from "@/components/music/SongComposer";
import { Card, SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton } from "@/components/music/SongStudio";
import { appendSongFields, emptySongForm, missingFields, type SongFormValue } from "@/components/music/song-form";
import { useDraft, useUnsavedGuard } from "@/components/music/useDraft";
import { FileManager } from "@/components/FileManager";
import { SongType } from "@/lib/constants";
import type { FileUploadData } from "@/types/song-files";

/** Publishes straight to the library, without review. */
export default function FastCreatePage() {
  const router = useRouter();
  const [song, setSong] = useState<SongFormValue>(() => emptySongForm());
  const [files, setFiles] = useState<FileUploadData[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const draft = useDraft("cantolico:draft:fast-song", song, setSong);
  const update = (patch: Partial<SongFormValue>) => setSong(current => ({ ...current, ...patch }));
  useUnsavedGuard(!sent && Boolean(song.title || song.markdown || files.length));

  const missing = missingFields(song);

  const submit = async () => {
    if (missing.length) return void toast.error(`Falta: ${missing.join(", ")}`);
    setSending(true);
    try {
      const data = new FormData();
      appendSongFields(data, song);
      const attachments = files.filter(file => file.description?.trim());
      data.append("files", JSON.stringify(attachments.map(file => ({
        fileType: file.fileType,
        fileName: file.file.name,
        description: file.description.trim(),
        fileSize: file.file.size,
      }))));
      attachments.forEach((file, index) => data.append(`file_${index}`, file.file));

      const response = await fetch("/api/admin/fastcreate", { method: "POST", body: data });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Erro ao criar música");

      setSent(true);
      draft.clear();
      toast.success("Música criada e publicada com sucesso!");
      router.push(`/musics/${result.slug}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao criar música");
    } finally {
      setSending(false);
    }
  };

  return (
    <SongStudio
      eyebrow="Admin · Publicação rápida"
      back={{ href: "/admin/dashboard", label: "Dashboard" }}
      title={song.title}
      author={song.author}
      onTitleChange={title => update({ title })}
      onAuthorChange={author => update({ author })}
      missing={missing}
      note="Publica sem passar por revisão"
      sidebar={<SongDetails value={song} onChange={update} />}
      actions={
        <StudioButton onClick={submit} busy={sending} disabled={missing.length > 0 || sent}>
          <Zap className="h-4 w-4" aria-hidden="true" /> Publicar agora
        </StudioButton>
      }
    >
      {draft.pending && <DraftBanner title={draft.pending.title} onRestore={draft.restore} onDiscard={draft.discard} />}
      {song.type === SongType.ACORDES && <SongComposer value={song.markdown} onChange={markdown => update({ markdown })} />}
      <Card title="Ficheiros (PDF e MP3)">
        <FileManager mode="create" onChange={setFiles} />
      </Card>
    </SongStudio>
  );
}
