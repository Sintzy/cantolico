/** Pure Premium entitlement rules. */
import { hasRole } from '../auth/roles';

export interface PremiumInput {
  plan?: string | null;
  /** `planStatus` is accepted too, so a raw User row can be passed. */
  status?: string | null;
  planStatus?: string | null;
  premiumUntil?: string | null;
  role?: string | null;
}

/**
 * - Administrators have every entitlement.
 * - `active` without an expiry is lifetime Premium (how one-time purchases are stored).
 * - `inactive` (time-boxed manual grant), `past_due` and `canceled` only count
 *   while an explicit expiry date lies in the future.
 */
export function isPremiumState(input: PremiumInput, now = Date.now()): boolean {
  if (hasRole(input.role, 'ADMIN')) return true;
  if (input.plan !== 'premium') return false;

  const status = input.status ?? input.planStatus ?? 'inactive';
  if (!input.premiumUntil) return status === 'active';

  const expiry = Date.parse(input.premiumUntil);
  return Number.isFinite(expiry) && expiry > now;
}

/**
 * A stored recurring subscription that claims Premium but has expired may simply
 * have missed its renewal webhook; only that case is worth asking Stripe about.
 */
export function needsStripeReconciliation(input: PremiumInput & { stripeSubscriptionId?: string | null }, now = Date.now()): boolean {
  return Boolean(input.stripeSubscriptionId) && input.plan === 'premium' && !isPremiumState(input, now);
}

/** Lifetime access: a one-time purchase (or manual grant) with no subscription and no end. */
export function isLifetimePremium(input: PremiumInput & { stripeSubscriptionId?: string | null }): boolean {
  return input.plan === 'premium'
    && (input.status ?? input.planStatus) === 'active'
    && !input.premiumUntil
    && !input.stripeSubscriptionId;
}
