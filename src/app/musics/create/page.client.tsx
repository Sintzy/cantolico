"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { DraftBanner } from "@/components/music/DraftBanner";
import { SongComposer } from "@/components/music/SongComposer";
import { Card, SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { appendSongFields, emptySongForm, missingFields, type SongFormValue } from "@/components/music/song-form";
import { useDraft, useUnsavedGuard } from "@/components/music/useDraft";
import { MediaUploader } from "@/components/media";
import { TurnstileCaptcha } from "@/components/TurnstileCaptcha";
import { useSession } from "@/hooks/useClerkSession";
import { SongType } from "@/lib/constants";
import { trackEvent } from "@/lib/umami";
import type { FileUploadData } from "@/types/song-files";

const SOURCE = "public_create_page";

/** Sends restricted accounts away before they write a whole song. */
function useModerationGate() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (status === "loading") return;
    if (!session) {
      router.push("/sign-in?redirect_url=/musics/create");
      return;
    }
    fetch("/api/user/moderation-status")
      .then(response => response.json())
      .then(data => {
        if (data.status === "BANNED") return router.push("/banned");
        if (data.status === "SUSPENDED") {
          toast.error("A tua conta está suspensa. Não podes criar músicas.", {
            description: data.reason ? `Motivo: ${data.reason}` : undefined,
          });
          return router.push("/");
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [session, status, router]);

  return checking || !session;
}

export default function CreateNewMusicPage() {
  const router = useRouter();
  const checking = useModerationGate();
  const [song, setSong] = useState<SongFormValue>(() => emptySongForm(""));
  const [files, setFiles] = useState<FileUploadData[]>([]);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const draft = useDraft("cantolico:draft:new-song", song, setSong);
  const update = (patch: Partial<SongFormValue>) => setSong(current => ({ ...current, ...patch }));
  useUnsavedGuard(!sent && Boolean(song.title || song.markdown || files.length));

  const isScore = song.type === SongType.PARTITURA;
  const missing = missingFields(song);
  if (isScore && files.length === 0) missing.push("partitura em PDF");
  if (!captcha && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) missing.push("verificação de segurança");

  const submit = async () => {
    trackEvent("song_create_submit_attempt", { source: SOURCE, type: song.type });
    if (missing.length) return void toast.error(`Falta: ${missing.join(", ")}`);

    setSending(true);
    try {
      const data = new FormData();
      data.append("id", crypto.randomUUID());
      appendSongFields(data, song);
      data.append("captchaToken", captcha ?? "");
      const attachments = files.filter(file => file.description?.trim());
      // Each attachment travels in its own fields, so nothing depends on parsing JSON out of multipart data.
      data.append("fileCount", String(attachments.length));
      attachments.forEach((file, index) => {
        data.append(`file_${index}`, file.file);
        data.append(`fileType_${index}`, file.fileType);
        data.append(`fileDescription_${index}`, file.description.trim());
      });

      const response = await fetch("/api/musics/create", { method: "POST", body: data });
      const result = await response.json().catch(() => {
        throw new Error("O servidor devolveu uma resposta inválida. Tenta novamente.");
      });
      if (!result.success) throw new Error(result.error || "Erro ao submeter a música");

      trackEvent("song_create_submit_success", { source: SOURCE, type: song.type });
      setSent(true);
      draft.clear();
      toast.success("A tua música foi enviada para revisão com sucesso!");
      router.push("/musics");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Erro de ligação ao submeter a música";
      trackEvent("song_create_submit_failed", { source: SOURCE, type: song.type, reason });
      toast.error(reason);
      // A captcha token is single use.
      setCaptcha(null);
      setCaptchaRound(round => round + 1);
    } finally {
      setSending(false);
    }
  };

  if (checking) return <StudioLoading label="A preparar o editor…" />;

  return (
    <SongStudio
      eyebrow="Novo cântico"
      back={{ href: "/musics", label: "Cânticos" }}
      title={song.title}
      author={song.author}
      onTitleChange={title => update({ title })}
      onAuthorChange={author => update({ author })}
      missing={missing}
      note="O rascunho fica guardado neste dispositivo"
      sidebar={<SongDetails value={song} onChange={update} />}
      actions={
        <StudioButton onClick={submit} busy={sending} disabled={missing.length > 0 || sent}>
          Enviar para revisão
        </StudioButton>
      }
    >
      {draft.pending && <DraftBanner title={draft.pending.title} onRestore={draft.restore} onDiscard={draft.discard} />}
      {!isScore && <SongComposer value={song.markdown} onChange={markdown => update({ markdown })} />}
      <Card title={isScore ? "Partitura (PDF) e áudio" : "Anexos (opcional)"}>
        <p className="text-sm text-stone-500">Dá uma descrição a cada ficheiro: só os ficheiros com descrição são enviados.</p>
        <MediaUploader maxPdfs={20} maxAudios={20} onChange={setFiles} />
      </Card>
      <Card title="Verificação de segurança">
        <TurnstileCaptcha key={captchaRound} onSuccess={setCaptcha} onError={() => setCaptcha(null)} onExpire={() => setCaptcha(null)} />
      </Card>
    </SongStudio>
  );
}
