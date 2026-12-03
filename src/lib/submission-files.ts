/** Server-only helpers for the `songs/<submissionId>/` storage folder. */
import { adminSupabase } from '@/lib/supabase-admin';

export type SubmissionMetadata = Record<
  string,
  { fileName?: string; fileType?: string; description?: string; isPrincipal?: boolean }
>;

export async function listSubmissionObjects(submissionId: string) {
  const { data, error } = await adminSupabase.storage
    .from('songs')
    .list(`songs/${submissionId}`, { limit: 200, sortBy: { column: 'name', order: 'asc' } });
  if (error) throw error;
  return data || [];
}

export async function readSubmissionMetadata(submissionId: string): Promise<SubmissionMetadata> {
  const { data } = await adminSupabase.storage.from('songs').download(`songs/${submissionId}/.metadata.json`);
  if (!data) return {};
  try {
    const parsed = JSON.parse(await data.text());
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function writeSubmissionMetadata(submissionId: string, metadata: SubmissionMetadata) {
  const { error } = await adminSupabase.storage
    .from('songs')
    .upload(`songs/${submissionId}/.metadata.json`, JSON.stringify(metadata, null, 2), {
      contentType: 'application/json', upsert: true, cacheControl: '0',
    });
  if (error) throw error;
}
