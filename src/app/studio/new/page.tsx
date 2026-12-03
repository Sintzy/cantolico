"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { DraftBanner } from "@/components/music/DraftBanner";
import { QualityCard } from "@/components/music/QualityCard";
import { savedLyrics } from "@/lib/music";
import { SongComposer } from "@/components/music/SongComposer";
import { Card, SongDetails } from "@/components/music/SongDetails";
import { SongStudio, StudioButton, StudioLoading } from "@/components/music/SongStudio";
import { appendSongFields, emptySongForm, missingFields, type SongFormValue } from "@/components/music/song-form";
import { useDraft, useUnsavedGuard } from "@/components/music/useDraft";
import { TurnstileCaptcha } from "@/components/TurnstileCaptcha";
import { useSession } from "@/hooks/useClerkSession";
import { FileManager } from "@/components/FileManager";
import { hasRole, parseRole } from "@/lib/auth/roles";
import { SongType } from "@/lib/constants";
import { trackEvent } from "@/lib/umami";
import type { FileUploadData } from "@/types/song-files";

const SOURCE = "studio_new";

/** Sends restricted accounts away before they write a whole song. */
function useModerationGate() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (status === "loading") return;
    if (!session) {
      router.push("/sign-in?redirect_url=/studio/new");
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

/** New songs: staff publish straight away, everyone else sends them for review. */
export default function NewSongPage() {
  const router = useRouter();
  const checking = useModerationGate();
  const { data: session } = useSession();
  const role = parseRole(session?.user?.role);
  const publishes = Boolean(role && hasRole(role, "REVIEWER"));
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
  if (isScore && !files.some(file => file.fileType === "PDF" && file.description?.trim())) missing.push("PDF com descrição");
  if (!publishes && !captcha && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) missing.push("verificação de segurança");

  const submit = async () => {
    trackEvent("song_create_submit_attempt", { source: SOURCE, type: song.type });
    if (missing.length) return void toast.error(`Falta: ${missing.join(", ")}`);

    setSending(true);
    try {
      const data = new FormData();
      appendSongFields(data, song);
      const attachments = files.filter(file => file.description?.trim());
      // Each attachment travels in its own fields, so nothing depends on parsing JSON out of multipart data.
      attachments.forEach((file, index) => data.append(`file_${index}`, file.file));
      if (publishes) {
        data.append("files", JSON.stringify(attachments.map(file => ({
          fileType: file.fileType, fileName: file.file.name, description: file.description.trim(), fileSize: file.file.size,
        }))));
      } else {
        data.append("id", crypto.randomUUID());
        data.append("captchaToken", captcha ?? "");
        data.append("fileCount", String(attachments.length));
        attachments.forEach((file, index) => {
          data.append(`fileType_${index}`, file.fileType);
          data.append(`fileDescription_${index}`, file.description.trim());
        });
      }

      const response = await fetch(publishes ? "/api/admin/fastcreate" : "/api/musics/create", { method: "POST", body: data });
      const result = await response.json().catch(() => {
        throw new Error("O servidor devolveu uma resposta inválida. Tenta novamente.");
      });
      if (!response.ok || !result.success) throw new Error(result.error || "Erro ao enviar a música");

      trackEvent("song_create_submit_success", { source: SOURCE, type: song.type });
      setSent(true);
      draft.clear();
      toast.success(publishes ? "Música publicada!" : "A tua música foi enviada para revisão com sucesso!");
      router.push(publishes ? `/musics/${result.slug}` : "/studio");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Erro de ligação ao enviar a música";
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
      back={{ href: "/studio", label: "Studio" }}
      title={song.title}
      author={song.author}
      onTitleChange={title => update({ title })}
      onAuthorChange={author => update({ author })}
      missing={missing}
      note={publishes ? "Publica sem passar por revisão" : "O rascunho fica guardado neste dispositivo"}
      sidebar={<><QualityCard song={{ ...song, markdown: savedLyrics(song.markdown), keyOriginal: "", mediaUrl: "" }} /><SongDetails value={song} onChange={update} /></>}
      actions={
        <StudioButton onClick={submit} busy={sending} disabled={missing.length > 0 || sent}>
          {publishes ? "Publicar" : "Enviar para revisão"}
        </StudioButton>
      }
    >
      {draft.pending && <DraftBanner title={draft.pending.title} onRestore={draft.restore} onDiscard={draft.discard} />}
      {!isScore && <SongComposer value={song.markdown} onChange={markdown => update({ markdown })} />}
      <Card title={isScore ? "Partitura (PDF) e áudio" : "Anexos (opcional)"}>
        <p className="text-sm text-stone-500">Dá uma descrição a cada ficheiro: só os ficheiros com descrição são enviados.</p>
        <FileManager mode="create" onChange={setFiles} />
      </Card>
      {!publishes && (
        <Card title="Verificação de segurança">
          <TurnstileCaptcha key={captchaRound} onSuccess={setCaptcha} onError={() => setCaptcha(null)} onExpire={() => setCaptcha(null)} />
        </Card>
      )}
    </SongStudio>
  );
}
