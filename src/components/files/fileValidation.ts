/** Validação de ficheiros pelos "magic bytes" (anti-XSS), partilhada pelos componentes de upload. */
import { FileType } from '@/types/song-files';

const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.ogg', '.m4a', '.aac'];
// Browsers disagree on WAV and M4A names; the server decides the real type from the content.
const AUDIO_MIME_TYPES = [
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
];

export const PDF_ACCEPT = 'application/pdf';
export const AUDIO_ACCEPT = AUDIO_MIME_TYPES.join(',');

export const MAX_SIZE_MB: Record<FileType, number> = {
  [FileType.PDF]: 50,
  [FileType.AUDIO]: 20,
};

export async function validatePdf(file: File): Promise<boolean> {
  try {
    if (!file.name.toLowerCase().endsWith('.pdf')) return false;
    if (file.type !== 'application/pdf' && file.type !== '') return false;
    const buffer = await file.slice(0, 5).arrayBuffer();
    return String.fromCharCode(...new Uint8Array(buffer)) === '%PDF-';
  } catch (error) {
    console.error('Erro ao validar PDF:', error);
    return false;
  }
}

/** Extensão e conteúdo. Não olha para o tipo MIME declarado pelo browser. */
export async function validateAudioContent(file: File): Promise<boolean> {
  try {
    const name = file.name.toLowerCase();
    if (!AUDIO_EXTENSIONS.some(extension => name.endsWith(extension))) return false;
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    return (
      (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || // ID3
      (b[0] === 0xff && (b[1] === 0xfb || b[1] === 0xf3 || b[1] === 0xf2)) || // MPEG
      (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) || // RIFF (WAV)
      (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) || // OggS
      (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) // ftyp (M4A/AAC)
    );
  } catch (error) {
    console.error('Erro ao validar áudio:', error);
    return false;
  }
}

/** Como `validateAudioContent`, mas também recusa tipos MIME fora da lista. */
export async function validateAudioStrict(file: File): Promise<boolean> {
  if (file.type && !AUDIO_MIME_TYPES.includes(file.type)) return false;
  return validateAudioContent(file);
}
