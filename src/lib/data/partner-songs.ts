/** Server-only support for the partner API's song mutations. */
import { adminSupabase } from '@/lib/supabase-admin';
import { hasRole } from '@/lib/auth/roles';
import { isSongSlugTaken } from '@/lib/data/songs';
import { titleToApiSlug } from '@/lib/partner-api-songs';
import { isMissingRelation } from '@/lib/postgrest';
import { firstFreeSlug } from '@/lib/slugs';

/** The administrator account that partner mutations are attributed to, or null when misconfigured. */
export async function getApiActorId(): Promise<number | null> {
  const configuredId = Number.parseInt(process.env.CANTOLICO_API_ACTOR_USER_ID || '', 10);
  if (!Number.isInteger(configuredId) || configuredId < 1) return null;
  const { data: actor, error } = await adminSupabase.from('User').select('id, role').eq('id', configuredId).maybeSingle();
  return !error && actor && hasRole(actor.role, 'ADMIN') ? actor.id : null;
}

/**
 * A requested slug is used as given or refused (`undefined`); otherwise the first
 * free one derived from the title. `null` when no slug can be derived.
 */
export async function uniqueApiSlug(title: string, requestedSlug?: string, excludeId?: string) {
  const base = requestedSlug || titleToApiSlug(title);
  if (!base) return null;
  const isTaken = (candidate: string) => isSongSlugTaken(candidate, excludeId);
  if (requestedSlug) return (await isTaken(base)) ? undefined : base;
  return firstFreeSlug(base, isTaken);
}

export async function auditApiMutation(
  actorId: number,
  apiKeyName: string,
  action: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  const { error } = await adminSupabase.from('AuditLog').insert({
    userId: actorId,
    action,
    entity: 'Song',
    entityId,
    metadata: { api_key_name: apiKeyName, ...metadata },
  });
  if (error && !isMissingRelation(error)) console.error('[PARTNER_API_AUDIT]', { code: error.code });
}
