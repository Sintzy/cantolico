/**
 * Sistema de Gestão de Ficheiros de Músicas
 * Suporta múltiplas partituras (PDFs) e ficheiros de áudio (MP3)
 * Usa descrições personalizadas para cada ficheiro
 */

export enum FileType {
  PDF = 'PDF',      // Partitura (qualquer tipo)
  AUDIO = 'AUDIO'   // Áudio (qualquer tipo)
}

/**
 * Razões possíveis para eliminação de ficheiros
 */
export enum FileDeletionReason {
  SUBMISSION_REJECTED = 'SUBMISSION_REJECTED',        // Submissão rejeitada
  SONG_DELETED = 'SONG_DELETED',                      // Música apagada
  FILE_REMOVED_BY_ADMIN = 'FILE_REMOVED_BY_ADMIN',    // Ficheiro removido manualmente
  FILE_REPLACED = 'FILE_REPLACED',                    // Ficheiro substituído por outro
  ORPHANED = 'ORPHANED'                               // Ficheiro órfão (sem música associada)
}

export interface FileUploadData {
  id?: string; // Optional - só existe após upload
  file: File;
  fileType: FileType;
  description: string; // Descrição personalizada
  uploading?: boolean;
  uploaded?: boolean;
  progress?: number;
  error?: string;
  fileId?: string; // ID do ficheiro após upload bem-sucedido
  fileName?: string; // Cache do nome do ficheiro
  fileSize?: number; // Cache do tamanho
  signedUrl?: string; // URL assinada para preview/download
  uploadedAt?: string; // Data de upload
  isUploading?: boolean; // Flag de upload em progresso
  uploadProgress?: number; // Progresso 0-100
  isMainPdf?: boolean; // Flag para indicar se é a partitura principal (apenas para PDFs)
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}
