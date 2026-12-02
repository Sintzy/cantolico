import { NextResponse, NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { withUserProtection } from "@/lib/enhanced-api-protection";
import { adminSupabase as supabase } from "@/lib/supabase-admin";
import { logger } from "@/lib/logger";
import { LogCategory } from "@/types/logging";
import { normalizeSongSource, toLyricsText } from "@/lib/music";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import {
  MAX_AUTHOR_LENGTH, MAX_DESCRIPTION_LENGTH, ValidationError,
  parseCapo, parseInstrument, parseMoments, parseOptionalText, parseOptionalUrl,
  parseSongType, parseSourceText, parseTags, parseTitle,
} from "@/lib/song-payload";
import {
  MAX_FILES_PER_REQUEST, MAX_TOTAL_UPLOAD_BYTES, sanitizeFileName, validateUpload,
  type DetectedFile, type UploadKind,
} from "@/lib/upload-validation";

interface PreparedFile {
  bytes: Uint8Array;
  detected: DetectedFile;
  fileName: string;
  description: string;
}

async function validateTurnstileToken(token: string): Promise<boolean> {
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: process.env.TURNSTILE_SECRET_KEY, response: token }),
    });
    const data = await response.json();
    return data.success === true;
  } catch {
    return false;
  }
}

async function prepareFile(file: File, kind: UploadKind, description: string): Promise<PreparedFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = validateUpload(bytes, bytes.length, kind);
  if (!checked.ok) throw new ValidationError(`${sanitizeFileName(file.name)}: ${checked.error}`);
  return { bytes, detected: checked.file, fileName: sanitizeFileName(file.name), description };
}

/** Multipart attachments: `fileCount` plus `file_N`, `fileType_N`, `fileDescription_N`. */
async function readFiles(formData: FormData): Promise<PreparedFile[]> {
  const countValue = formData.get("fileCount");
  const count = countValue === null ? 0 : Number(countValue);
  if (!Number.isInteger(count) || count < 0 || count > MAX_FILES_PER_REQUEST) {
    throw new ValidationError("Número de ficheiros inválido");
  }

  const entries: Array<{ file: File; kind: UploadKind; description: string }> = [];
  for (let index = 0; index < count; index++) {
    const file = formData.get(`file_${index}`);
    const kind = formData.get(`fileType_${index}`)?.toString();
    const description = formData.get(`fileDescription_${index}`)?.toString().trim();
    if (!(file instanceof File) || (kind !== 'PDF' && kind !== 'AUDIO')) {
      throw new ValidationError(`Dados inválidos para o ficheiro ${index + 1}`);
    }
    if (!description || description.length > MAX_DESCRIPTION_LENGTH) {
      throw new ValidationError(`A descrição do ficheiro ${index + 1} é obrigatória e pode ter no máximo ${MAX_DESCRIPTION_LENGTH} caracteres`);
    }
    entries.push({ file, kind, description });
  }
  // Legacy single-file fields, validated like any other attachment.
  for (const [field, kind, description] of [['pdf', 'PDF', 'Partitura'], ['audio', 'AUDIO', 'Áudio']] as const) {
    const file = formData.get(field);
    if (file instanceof File && file.size > 0) entries.push({ file, kind, description });
  }

  if (entries.length > MAX_FILES_PER_REQUEST) throw new ValidationError("Número de ficheiros inválido");
  if (entries.reduce((total, entry) => total + entry.file.size, 0) > MAX_TOTAL_UPLOAD_BYTES) {
    throw new ValidationError(`O tamanho total dos ficheiros excede ${MAX_TOTAL_UPLOAD_BYTES / 1024 / 1024}MB`);
  }

  const prepared: PreparedFile[] = [];
  for (const entry of entries) prepared.push(await prepareFile(entry.file, entry.kind, entry.description));
  return prepared;
}

export const POST = withUserProtection<any>(async (req: NextRequest, session: any) => {
  const limited = await enforceRateLimit(RATE_LIMITS.submission, `user:${session.user.id}`);
  if (limited) return limited as NextResponse;

  const declaredLength = Number(req.headers.get('content-length') || 0);
  if (declaredLength > MAX_TOTAL_UPLOAD_BYTES + 2 * 1024 * 1024) {
    return NextResponse.json({ error: "Pedido demasiado grande" }, { status: 413 });
  }

  const formData = await req.formData();

  const captchaToken = formData.get("captchaToken")?.toString();
  if (!captchaToken) {
    return NextResponse.json({ error: "Token do captcha é obrigatório" }, { status: 400 });
  }
  if (!(await validateTurnstileToken(captchaToken))) {
    return NextResponse.json({ error: "Captcha inválido. Tente novamente." }, { status: 400 });
  }

  let submissionRow: Record<string, unknown>;
  let markdown = '';
  let files: PreparedFile[];
  try {
    const text = (key: string) => formData.get(key)?.toString() ?? '';
    const type = parseSongType(text("type"));
    const rawMarkdown = parseSourceText(text("markdown"));
    markdown = normalizeSongSource(rawMarkdown);
    submissionRow = {
      title: parseTitle(text("title")),
      author: parseOptionalText(text("author"), "Autor", MAX_AUTHOR_LENGTH),
      moment: parseMoments(text("moments") || "[]"),
      type,
      mainInstrument: parseInstrument(text("instrument")),
      capo: parseCapo(text("capo")),
      tags: parseTags(text("tags")),
      spotifyLink: parseOptionalUrl(text("spotifyLink"), "Spotify"),
      youtubeLink: parseOptionalUrl(text("youtubeLink"), "YouTube"),
    };
    files = await readFiles(formData);
    if (type === 'ACORDES' && !toLyricsText(rawMarkdown) && !markdown.trim()) {
      throw new ValidationError('Letra da música é obrigatória');
    }
    if (type === 'PARTITURA' && !files.some((file) => file.detected.kind === 'PDF')) {
      throw new ValidationError('Carrega pelo menos um ficheiro PDF para a partitura');
    }
  } catch (error) {
    if (error instanceof ValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }

  const submissionId = randomUUID();
  const folder = `songs/${submissionId}`;
  const uploaded: string[] = [];
  const upload = async (path: string, body: Uint8Array | string, contentType: string) => {
    const { error } = await supabase.storage.from("songs").upload(path, body, { contentType });
    if (error) throw new Error(`Upload failed: ${error.message}`);
    uploaded.push(path);
  };

  try {
    const metadata: Record<string, { fileName: string; fileType: string; description: string }> = {};
    let pdfPath: string | null = null;
    let audioPath: string | null = null;
    for (const file of files) {
      const name = `${randomUUID()}.${file.detected.extension}`;
      await upload(`${folder}/${name}`, file.bytes, file.detected.mimeType);
      metadata[name] = { fileName: file.fileName, fileType: file.detected.kind, description: file.description };
      if (file.detected.kind === 'PDF') pdfPath ??= `${folder}/${name}`;
      else audioPath ??= `${folder}/${name}`;
    }
    if (markdown) await upload(`${folder}/${submissionId}.md`, markdown, "text/markdown");
    if (files.length) await upload(`${folder}/.metadata.json`, JSON.stringify(metadata, null, 2), 'application/json');

    const { error: insertError } = await supabase.from('SongSubmission').insert({
      ...submissionRow,
      id: submissionId,
      submitterId: session.user.id,
      status: "PENDING",
      tempSourceType: markdown ? "MARKDOWN" : "PDF",
      tempPdfKey: pdfPath,
      tempText: markdown || null,
      mediaUrl: audioPath,
    });
    if (insertError) throw new Error(`Supabase error: ${insertError.message}`);
  } catch (error) {
    if (uploaded.length) await supabase.storage.from("songs").remove(uploaded);
    logger.error('Failed to create music submission', {
      category: LogCategory.SUBMISSION,
      user: { user_id: session.user.id },
      domain: { submission_id: submissionId },
      error: { error_message: error instanceof Error ? error.message : String(error) },
    });
    return NextResponse.json({ error: "Não foi possível guardar a submissão. Tenta novamente." }, { status: 500 });
  }

  logger.success('Music submission created successfully', {
    category: LogCategory.SUBMISSION,
    user: { user_id: session.user.id },
    domain: { submission_id: submissionId },
    details: { file_count: files.length },
    tags: ['music-submission', 'pending-review'],
  });

  return NextResponse.json({ success: true, submissionId });
});
