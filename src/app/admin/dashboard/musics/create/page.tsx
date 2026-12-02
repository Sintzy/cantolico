"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { DraftBanner } from "@/components/music/DraftBanner";
import { SongComposer } from "@/components/music/SongComposer";
import { Card, SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton } from "@/components/music/SongStudio";
import { appendSongFields, emptySongForm, missingFields, type SongFormValue } from "@/components/music/song-form";
import { useDraft, useUnsavedGuard } from "@/components/music/useDraft";
import { FileManager } from "@/components/FileManager";
import { TurnstileCaptcha } from "@/components/TurnstileCaptcha";
import { SongType } from "@/lib/constants";
import type { FileUploadData } from "@/types/song-files";

/** Admin submission with attachments; the song still goes through review. */
export default function AdminCreateMusicPage() {
  const router = useRouter();
  const [id] = useState(() => crypto.randomUUID());
  const [song, setSong] = useState<SongFormValue>(() => emptySongForm());
  const [files, setFiles] = useState<FileUploadData[]>([]);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const draft = useDraft("cantolico:draft:admin-song", song, setSong);
  const update = (patch: Partial<SongFormValue>) => setSong(current => ({ ...current, ...patch }));
  useUnsavedGuard(!sent && Boolean(song.title || song.markdown || files.length));

  const isScore = song.type === SongType.PARTITURA;
  const missing = missingFields(song);
  if (isScore && !files.some(file => file.fileType === "PDF" && file.description?.trim())) missing.push("PDF com descrição");
  if (!captcha && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) missing.push("verificação de segurança");

  const submit = async () => {
    if (missing.length) return void toast.error(`Falta: ${missing.join(", ")}`);
    setSending(true);
    try {
      const data = new FormData();
      data.append("id", id);
      appendSongFields(data, song);
      data.append("captchaToken", captcha ?? "");
      const attachments = files.filter(file => file.description?.trim());
      attachments.forEach((file, index) => {
        data.append(`file_${index}`, file.file);
        data.append(`fileType_${index}`, file.fileType);
        data.append(`fileDescription_${index}`, file.description.trim());
      });
      data.append("fileCount", String(attachments.length));

      const response = await fetch("/api/musics/create", { method: "POST", body: data });
      const result = await response.json().catch(() => {
        throw new Error("O servidor devolveu uma resposta inválida. Tenta novamente.");
      });
      if (!response.ok || !result.success) throw new Error(result.error || "Erro ao criar música");

      setSent(true);
      draft.clear();
      toast.success("Música enviada para revisão com sucesso");
      router.push("/admin/dashboard/musics");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao criar música");
      setCaptcha(null);
      setCaptchaRound(round => round + 1);
    } finally {
      setSending(false);
    }
  };

  return (
    <SongStudio
      eyebrow="Admin · Criar cântico"
      back={{ href: "/admin/dashboard/musics", label: "Músicas" }}
      title={song.title}
      author={song.author}
      onTitleChange={title => update({ title })}
      onAuthorChange={author => update({ author })}
      missing={missing}
      note="Vai para a fila de revisão"
      sidebar={<SongDetails value={song} onChange={update} />}
      actions={<StudioButton onClick={submit} busy={sending} disabled={missing.length > 0 || sent}>Enviar para revisão</StudioButton>}
    >
      {draft.pending && <DraftBanner title={draft.pending.title} onRestore={draft.restore} onDiscard={draft.discard} />}
      {!isScore && <SongComposer value={song.markdown} onChange={markdown => update({ markdown })} />}
      <Card title="Ficheiros (PDF e MP3)">
        <FileManager mode="create" onChange={setFiles} />
      </Card>
      <Card title="Verificação de segurança">
        <TurnstileCaptcha key={captchaRound} onSuccess={setCaptcha} onError={() => setCaptcha(null)} onExpire={() => setCaptcha(null)} />
      </Card>
    </SongStudio>
  );
}
