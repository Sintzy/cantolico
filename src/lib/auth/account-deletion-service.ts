/**
 * The one account deletion used by self-delete, admin delete and the Clerk
 * `user.deleted` webhook. The `User` row is anonymised rather than deleted, so
 * published songs, history and foreign keys stay intact.
 */
import { adminSupabase as db } from '@/lib/supabase-admin';
import { escapeLikePattern, normalizeEmail } from '@/lib/mass-collaboration';
import { stripeRequest, StripeRequestError, type StripeSubscriptionList } from '@/lib/stripe';
import { AccountDeletionError, runAccountDeletion, type AccountDeletionOperations } from './account-deletion';
import { deleteClerkUser, fetchClerkUser } from './clerk-api';
import { ServiceError } from './service-error';

const BUCKET = 'songs';
const CHUNK = 100;

export interface AccountDeletionSummary {
  deletedSubmissions: number;
  preservedSubmissions: number;
  deletedPlaylists: number;
  deletedStars: number;
  deletedMasses: number;
  warnings: string[];
}

type QueryResult<T> = { data: T | null; error: { message: string; code?: string } | null; count?: number | null };

async function check<T>(query: PromiseLike<QueryResult<T>>, what: string): Promise<QueryResult<T>> {
  const result = await query;
  if (result.error) throw new Error(`${what}: ${result.error.code ?? ''} ${result.error.message}`);
  return result;
}

/** Ids of every row owned by the user, read page by page. */
async function ownedIds(table: 'Playlist' | 'Mass', userId: number): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await check<Array<{ id: string }>>(
      db.from(table).select('id').eq('userId', userId).order('id').range(from, from + 999),
      `list ${table}`,
    );
    ids.push(...(data ?? []).map(row => row.id));
    if ((data?.length ?? 0) < 1000) return ids;
  }
}

async function deleteOwned(
  table: 'Playlist' | 'Mass',
  children: Array<[table: string, column: string]>,
  userId: number,
): Promise<number> {
  const ids = await ownedIds(table, userId);
  for (let start = 0; start < ids.length; start += CHUNK) {
    const chunk = ids.slice(start, start + CHUNK);
    for (const [child, column] of children) {
      await check(db.from(child).delete().in(column, chunk), `delete ${child}`);
    }
    await check(db.from(table).delete().in('id', chunk), `delete ${table}`);
  }
  return ids.length;
}

async function cancelStripeSubscriptions(customerId: string | null, subscriptionId: string | null): Promise<void> {
  const ids = new Set<string>();
  if (subscriptionId) ids.add(subscriptionId);
  if (customerId) {
    try {
      const list = await stripeRequest<StripeSubscriptionList>(
        `/subscriptions?customer=${encodeURIComponent(customerId)}&status=all&limit=100`,
      );
      for (const item of list.data) {
        if (!['canceled', 'incomplete_expired'].includes(item.status)) ids.add(item.id);
      }
    } catch (error) {
      if (!(error instanceof StripeRequestError && error.status === 404)) throw error;
    }
  }

  for (const id of ids) {
    try {
      const current = await stripeRequest<{ status: string }>(`/subscriptions/${encodeURIComponent(id)}`);
      if (['canceled', 'incomplete_expired'].includes(current.status)) continue;
      await stripeRequest(`/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (error) {
      if (!(error instanceof StripeRequestError && error.status === 404)) throw error;
    }
  }
  // The Stripe customer and payment records are kept for accounting.
}

/**
 * @param identityAlreadyDeleted set by the Clerk `user.deleted` webhook.
 */
export async function deleteUserAccount(
  userId: number,
  options: { identityAlreadyDeleted?: boolean } = {},
): Promise<AccountDeletionSummary> {
  const { data: user } = await check<any>(
    db.from('User')
      .select('id, email, clerkUserId, stripeCustomerId, stripeSubscriptionId')
      .eq('id', userId)
      .maybeSingle(),
    'load user',
  );
  if (!user) throw new ServiceError('Utilizador não encontrado.', 404);

  const clerkUserId: string | null = user.clerkUserId;
  const emails = new Set<string>();
  const addEmail = (value: unknown) => {
    const email = normalizeEmail(value);
    if (email && !email.endsWith('@deleted.local')) emails.add(email);
  };
  addEmail(user.email);
  if (clerkUserId && !options.identityAlreadyDeleted) {
    // Memberships are keyed by email, so cover every verified address of the account.
    const clerkUser = await fetchClerkUser(clerkUserId);
    clerkUser?.email_addresses
      ?.filter(item => item.verification?.status === 'verified')
      .forEach(item => addEmail(item.email_address));
  }

  const summary: AccountDeletionSummary = {
    deletedSubmissions: 0,
    preservedSubmissions: 0,
    deletedPlaylists: 0,
    deletedStars: 0,
    deletedMasses: 0,
    warnings: [],
  };

  const operations: AccountDeletionOperations = {
    cancelBilling: () => cancelStripeSubscriptions(user.stripeCustomerId, user.stripeSubscriptionId),

    async removeUnpublishedSubmissions() {
      const { data } = await check<Array<{ id: string; status: string }>>(
        db.from('SongSubmission').select('id, status').eq('submitterId', userId).limit(1000),
        'list submissions',
      );
      const removable = (data ?? []).filter(item => ['PENDING', 'REJECTED'].includes(item.status));
      summary.preservedSubmissions = (data?.length ?? 0) - removable.length;

      for (const submission of removable) {
        if (!/^[A-Za-z0-9-]+$/.test(String(submission.id))) throw new Error('unexpected submission id');
        // Storage first: if it fails, the row that points at the folder survives for the retry.
        const folder = `songs/${submission.id}`;
        const listed = await db.storage.from(BUCKET).list(folder, { limit: 1000 });
        if (listed.error) throw new Error(`list storage: ${listed.error.message}`);
        if (listed.data.length) {
          const removed = await db.storage.from(BUCKET).remove(listed.data.map(file => `${folder}/${file.name}`));
          if (removed.error) throw new Error(`remove storage: ${removed.error.message}`);
        }
        await check(db.from('SongSubmission').delete().eq('id', submission.id), 'delete submission');
        summary.deletedSubmissions += 1;
      }
    },

    async removeStars() {
      const { count } = await check(db.from('Star').delete({ count: 'exact' }).eq('userId', userId), 'delete stars');
      summary.deletedStars = count ?? 0;
    },

    async removeMemberships() {
      for (const email of emails) {
        const pattern = escapeLikePattern(email);
        await check(db.from('PlaylistMember').delete().ilike('userEmail', pattern), 'delete playlist memberships');
        await check(db.from('MassMember').delete().ilike('userEmail', pattern), 'delete mass memberships');
      }
    },

    async removePlaylists() {
      summary.deletedPlaylists = await deleteOwned('Playlist', [['PlaylistItem', 'playlistId'], ['PlaylistMember', 'playlistId']], userId);
    },

    async removeMasses() {
      summary.deletedMasses = await deleteOwned('Mass', [['MassItem', 'massId'], ['MassMember', 'massId']], userId);
    },

    async scrubModerationData() {
      await check(db.from('UserModeration').update({ ipAddress: null }).eq('userId', userId), 'scrub moderation');
      await check(db.from('ModerationHistory').update({ ipAddress: null }).eq('userId', userId), 'scrub moderation history');
    },

    async scrubLogs() {
      await check(
        db.from('logs').update({ user_email: null, ip_address: null, user_agent: null }).eq('user_id', userId),
        'scrub logs',
      );
    },

    async anonymizeUser() {
      // clerkUserId is kept until the identity is gone, so a failed run can be retried.
      await check(
        db.from('User').update({
          email: `deleted_${userId}@deleted.local`,
          name: 'Utilizador Eliminado',
          image: null,
          role: 'USER',
          emailVerified: null,
          plan: 'free',
          planStatus: 'inactive',
          premiumUntil: null,
          stripeSubscriptionId: null,
          updatedAt: new Date().toISOString(),
        }).eq('id', userId),
        'anonymize user',
      );
      // Legacy column; tolerated if it no longer exists.
      const { error } = await db.from('User').update({ passwordHash: null }).eq('id', userId);
      if (error && !['42703', 'PGRST204'].includes(error.code)) throw new Error(`clear password hash: ${error.message}`);
    },

    async deleteIdentity() {
      if (clerkUserId && !options.identityAlreadyDeleted) await deleteClerkUser(clerkUserId);
    },

    async unlinkIdentity() {
      await check(db.from('User').update({ clerkUserId: null }).eq('id', userId), 'unlink identity');
    },
  };

  try {
    summary.warnings = (await runAccountDeletion(operations)).warnings;
  } catch (error) {
    if (error instanceof AccountDeletionError) {
      console.error('[ACCOUNT_DELETION] Failed:', {
        userId,
        step: error.step,
        reason: error.cause instanceof Error ? error.cause.message : 'unknown',
      });
    }
    throw error;
  }

  return summary;
}
