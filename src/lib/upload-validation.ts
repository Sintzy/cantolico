/**
 * Server-side upload validation. The client's file name and MIME type are never
 * trusted: kind, extension and content type all come from the magic bytes.
 */

export type UploadKind = 'PDF' | 'AUDIO';

export interface DetectedFile {
  kind: UploadKind;
  extension: 'pdf' | 'mp3' | 'wav' | 'ogg' | 'm4a' | 'aac';
  mimeType: 'application/pdf' | 'audio/mpeg' | 'audio/wav' | 'audio/ogg' | 'audio/mp4' | 'audio/aac';
}

export const MAX_FILE_BYTES: Record<UploadKind, number> = {
  PDF: 50 * 1024 * 1024,
  AUDIO: 20 * 1024 * 1024,
};
export const MAX_TOTAL_UPLOAD_BYTES = 120 * 1024 * 1024;
export const MAX_FILES_PER_REQUEST = 40;
/** How many leading bytes `detectFileType` needs. */
export const SNIFF_BYTES = 16;

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

export function detectFileType(bytes: Uint8Array): DetectedFile | null {
  if (bytes.length < 12) return null;
  if (ascii(bytes, 0, 5) === '%PDF-') return { kind: 'PDF', extension: 'pdf', mimeType: 'application/pdf' };

  const mp3: DetectedFile = { kind: 'AUDIO', extension: 'mp3', mimeType: 'audio/mpeg' };
  if (ascii(bytes, 0, 3) === 'ID3') return mp3;
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE') {
    return { kind: 'AUDIO', extension: 'wav', mimeType: 'audio/wav' };
  }
  if (ascii(bytes, 0, 4) === 'OggS') return { kind: 'AUDIO', extension: 'ogg', mimeType: 'audio/ogg' };
  if (ascii(bytes, 4, 4) === 'ftyp' && /^(M4A |M4B |mp41|mp42|isom|iso2|dash)/.test(ascii(bytes, 8, 4))) {
    return { kind: 'AUDIO', extension: 'm4a', mimeType: 'audio/mp4' };
  }
  // ADTS AAC: sync word 0xFFF with layer bits 00.
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return { kind: 'AUDIO', extension: 'aac', mimeType: 'audio/aac' };
  // Bare MPEG audio frame: 11 sync bits, a valid version and layer III.
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x18) !== 0x08 && (bytes[1] & 0x06) === 0x02) {
    return mp3;
  }
  return null;
}

export function validateUpload(
  bytes: Uint8Array,
  size: number,
  expectedKind?: UploadKind,
): { ok: true; file: DetectedFile } | { ok: false; error: string } {
  const file = detectFileType(bytes);
  if (!file) return { ok: false, error: 'Tipo de ficheiro não suportado (apenas PDF ou áudio válidos)' };
  if (expectedKind && file.kind !== expectedKind) {
    return { ok: false, error: 'O conteúdo do ficheiro não corresponde ao tipo selecionado' };
  }
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: 'Ficheiro vazio' };
  if (size > MAX_FILE_BYTES[file.kind]) {
    return { ok: false, error: `Ficheiro demasiado grande. Máximo: ${MAX_FILE_BYTES[file.kind] / 1024 / 1024}MB` };
  }
  return { ok: true, file };
}

const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'm4a', 'aac'] as const;
const MIME_BY_EXTENSION: Record<DetectedFile['extension'], DetectedFile['mimeType']> = {
  pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac',
};

/** For direct-to-storage uploads, where bytes are only available afterwards. */
export function declaredFileType(fileName: string, kind: UploadKind): DetectedFile | null {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  const allowed: readonly string[] = kind === 'PDF' ? ['pdf'] : AUDIO_EXTENSIONS;
  if (!allowed.includes(extension)) return null;
  const known = extension as DetectedFile['extension'];
  return { kind, extension: known, mimeType: MIME_BY_EXTENSION[known] };
}

/** A display name only; it never becomes part of a storage key. */
export function sanitizeFileName(name: string, maxLength = 200): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is being removed
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>"]/g, '').trim().slice(-maxLength);
  return cleaned || 'ficheiro';
}

/** A single object name inside a storage folder (no separators, no traversal). */
export function isPlainObjectName(name: unknown): name is string {
  return typeof name === 'string' && name.length > 0 && name.length <= 300
    // eslint-disable-next-line no-control-regex -- control characters are exactly what is being removed
    && !/[\\/\u0000-\u001f]/.test(name) && !name.startsWith('.') && !name.includes('..');
}
