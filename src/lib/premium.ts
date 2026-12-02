import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { NextResponse } from 'next/server';
import { mapStripeSubscriptionStatus, retrieveLatestCustomerSubscription, retrieveSubscription, subscriptionPeriodEndIso } from '@/lib/stripe';
import { isPremiumState, needsStripeReconciliation } from '@/lib/billing/premium-state';

export { isPremiumState };

/** Minimum time between Stripe lookups for the same account (per server instance). */
const RECONCILE_INTERVAL_MS = 15 * 60 * 1000;
const lastReconciliation = new Map<number, number>();

function claimReconciliation(userId: number): boolean {
  const now = Date.now();
  if (now - (lastReconciliation.get(userId) ?? 0) < RECONCILE_INTERVAL_MS) return false;
  if (lastReconciliation.size > 1000) lastReconciliation.clear();
  lastReconciliation.set(userId, now);
  return true;
}

export type UserPlan = 'free' | 'premium';
export type UserPlanStatus = 'inactive' | 'active' | 'past_due' | 'canceled';

export type PremiumFeature =
  | 'unlimited_playlists'
  | 'unlimited_masses'
  | 'export_pdf_without_logo'
  | 'export_ppt'
  | 'duplicate_mass';

export const FREE_LIMITS = {
  playlists: 3,
  masses: 3,
} as const;

export interface PremiumState {
  plan: UserPlan;
  status: UserPlanStatus;
  premiumUntil: string | null;
  isPremium: boolean;
  canManageBilling: boolean;
  premiumSource: 'stripe' | 'manual' | 'free';
}

async function syncPremiumStateFromStripe(data: {
  id: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}) {
  let subscription = data.stripeSubscriptionId
    ? await retrieveSubscription(data.stripeSubscriptionId)
    : data.stripeCustomerId
      ? await retrieveLatestCustomerSubscription(data.stripeCustomerId)
      : null;

  if (
    subscription &&
    !['active', 'trialing', 'past_due'].includes(subscription.status) &&
    data.stripeCustomerId
  ) {
    subscription = await retrieveLatestCustomerSubscription(data.stripeCustomerId);
  }

  if (!subscription) return null;

  const { plan, planStatus } = mapStripeSubscriptionStatus(subscription.status);
  const premiumUntil = subscriptionPeriodEndIso(subscription);
  const stripeCustomerId = typeof subscription.customer === 'string'
    ? subscription.customer
    : data.stripeCustomerId;

  const update = {
    plan,
    planStatus,
    premiumUntil,
    stripeCustomerId,
    stripeSubscriptionId: subscription.id,
    updatedAt: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('User')
    .update(update)
    .eq('id', data.id);

  if (error) {
    console.error('[PREMIUM] Failed to sync Stripe state:', { userId: data.id, code: error.code });
  }

  return {
    plan,
    status: planStatus,
    premiumUntil,
    stripeCustomerId,
    stripeSubscriptionId: subscription.id,
  };
}

export async function getUserPremiumState(userId: number): Promise<PremiumState> {
  const { data, error } = await supabase
    .from('User')
    .select('id, role, plan, planStatus, premiumUntil, stripeCustomerId, stripeSubscriptionId')
    .eq('id', userId)
    .single();

  if (error || !data) {
    return {
      plan: 'free',
      status: 'inactive',
      premiumUntil: null,
      isPremium: false,
      canManageBilling: false,
      premiumSource: 'free',
    };
  }

  let plan = (data.plan || 'free') as UserPlan;
  let status = (data.planStatus || 'inactive') as UserPlanStatus;
  let premiumUntil = data.premiumUntil || null;

  let isPremium = isPremiumState({ plan, status, premiumUntil, role: data.role });
  let stripeCustomerId = data.stripeCustomerId || null;
  let stripeSubscriptionId = data.stripeSubscriptionId || null;

  if (needsStripeReconciliation({ plan, status, premiumUntil, role: data.role, stripeSubscriptionId }) && claimReconciliation(data.id)) {
    const synced = await syncPremiumStateFromStripe({
      id: data.id,
      stripeCustomerId: data.stripeCustomerId || null,
      stripeSubscriptionId: data.stripeSubscriptionId || null,
    }).catch(error => {
      console.error('[PREMIUM] Stripe fallback sync failed:', error instanceof Error ? error.message : 'unknown error');
      return null;
    });

    if (synced) {
      plan = synced.plan;
      status = synced.status;
      premiumUntil = synced.premiumUntil;
      stripeCustomerId = synced.stripeCustomerId || stripeCustomerId;
      stripeSubscriptionId = synced.stripeSubscriptionId || stripeSubscriptionId;
      isPremium = isPremiumState({ plan, status, premiumUntil, role: data.role });
    }
  }

  // A customer ID is also created for a one-time Checkout payment. Only a
  // stored subscription may be managed in the Stripe billing portal.
  const canManageBilling = Boolean(stripeCustomerId && stripeSubscriptionId);
  const premiumSource = canManageBilling
    ? 'stripe'
    : isPremium
      ? 'manual'
      : 'free';

  return {
    plan,
    status,
    premiumUntil,
    isPremium,
    canManageBilling,
    premiumSource,
  };
}

export async function userCanUseFeature(userId: number, feature: PremiumFeature): Promise<boolean> {
  const state = await getUserPremiumState(userId);
  if (state.isPremium) return true;

  switch (feature) {
    case 'unlimited_playlists':
    case 'unlimited_masses':
    case 'export_pdf_without_logo':
    case 'export_ppt':
    case 'duplicate_mass':
      return false;
    default:
      return false;
  }
}

export async function getUserResourceCount(
  userId: number,
  table: 'Playlist' | 'Mass'
): Promise<number> {
  const { count, error } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('userId', userId);

  // Throw rather than report 0, which would let free accounts past their limit.
  if (error) {
    console.error(`[PREMIUM] Failed to count ${table}:`, { code: error.code });
    throw new Error(`Failed to count ${table}`);
  }

  return count || 0;
}

export async function canCreatePlaylist(userId: number): Promise<{ allowed: boolean; limit: number; current: number }> {
  const state = await getUserPremiumState(userId);
  const current = await getUserResourceCount(userId, 'Playlist');
  return {
    allowed: state.isPremium || current < FREE_LIMITS.playlists,
    limit: FREE_LIMITS.playlists,
    current,
  };
}

export async function canCreateMass(userId: number): Promise<{ allowed: boolean; limit: number; current: number }> {
  const state = await getUserPremiumState(userId);
  const current = await getUserResourceCount(userId, 'Mass');
  return {
    allowed: state.isPremium || current < FREE_LIMITS.masses,
    limit: FREE_LIMITS.masses,
    current,
  };
}

export function premiumRequiredResponse(feature: PremiumFeature, message: string) {
  return NextResponse.json(
    {
      error: message,
      code: 'PREMIUM_REQUIRED',
      feature,
    },
    { status: 402 }
  );
}
