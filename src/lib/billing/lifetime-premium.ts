/** Granting and revoking the one-time (lifetime) Premium purchase. Server only. */
import { adminSupabase } from '@/lib/supabase-admin';
import { stripeRequest } from '@/lib/stripe';
import { paymentStillStands, disputeOutcome, type PaymentIntentSnapshot } from './payments';

const PREMIUM_TYPE = 'premium_lifetime';

function retrievePaymentIntent(id: string) {
  return stripeRequest<PaymentIntentSnapshot>(
    `/payment_intents/${encodeURIComponent(id)}?expand[]=latest_charge`,
  );
}

const idOf = (value: unknown): string | null =>
  typeof value === 'string' ? value : (value as { id?: string } | null)?.id ?? null;

async function setPremium(userId: number, customerId: string | null) {
  const { data, error } = await adminSupabase
    .from('User')
    .update({
      plan: 'premium',
      planStatus: 'active',
      // null is the durable representation of lifetime access in the existing
      // schema. Clearing the subscription ID is also what distinguishes it
      // from a legacy recurring plan in the billing portal.
      premiumUntil: null,
      ...(customerId ? { stripeCustomerId: customerId } : {}),
      stripeSubscriptionId: null,
      updatedAt: new Date().toISOString(),
    })
    .eq('id', userId)
    .select('id');

  if (error) throw new Error(`Premium grant failed: ${error.message}`);
  if (!data?.length) console.error('[PREMIUM] Compra paga sem conta correspondente', { userId });
}

export async function grantLifetimePremium(session: any) {
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
    console.warn('[STRIPE WEBHOOK] Pagamento Premium ainda não confirmado:', session.id);
    return;
  }

  const userId = Number(session.metadata?.userId || session.client_reference_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    console.error('[STRIPE WEBHOOK] Compra Premium sem utilizador:', session.id);
    return;
  }

  // A refund or dispute may have been delivered before this (or this is a replay).
  const paymentIntentId = idOf(session.payment_intent);
  if (paymentIntentId && !paymentStillStands(await retrievePaymentIntent(paymentIntentId))) return;

  await setPremium(userId, idOf(session.customer));
}

/** True when the customer holds another lifetime payment that was not reversed. */
async function hasOtherStandingPayment(customerId: string, excludedIntent: string): Promise<boolean> {
  const list = await stripeRequest<{ data: PaymentIntentSnapshot[] }>(
    `/payment_intents?customer=${encodeURIComponent(customerId)}&limit=100&expand[]=data.latest_charge`,
  );
  return list.data.some(intent =>
    intent.id !== excludedIntent && intent.metadata?.type === PREMIUM_TYPE && paymentStillStands(intent));
}

async function revokeFor(intent: PaymentIntentSnapshot) {
  const userId = Number(intent.metadata?.userId);
  if (intent.metadata?.type !== PREMIUM_TYPE || !Number.isInteger(userId)) return;

  const customerId = idOf(intent.customer);
  if (customerId && await hasOtherStandingPayment(customerId, intent.id)) return;

  const { error } = await adminSupabase
    .from('User')
    .update({ plan: 'free', planStatus: 'canceled', premiumUntil: null, updatedAt: new Date().toISOString() })
    .eq('id', userId)
    // A recurring subscription is governed by its own events.
    .is('stripeSubscriptionId', null);

  if (error) throw new Error(`Premium revocation failed: ${error.message}`);
}

/** `charge.refunded`: only a full refund removes Premium. */
export async function applyRefund(charge: { refunded?: boolean; payment_intent?: unknown }) {
  const intentId = idOf(charge.payment_intent);
  if (!charge.refunded || !intentId) return;
  await revokeFor(await retrievePaymentIntent(intentId));
}

export async function applyDispute(dispute: { status: string; payment_intent?: unknown }) {
  const intentId = idOf(dispute.payment_intent);
  const outcome = disputeOutcome(dispute.status);
  if (!intentId || outcome === 'ignore') return;

  const intent = await retrievePaymentIntent(intentId);
  if (outcome === 'revoke') return revokeFor(intent);

  const userId = Number(intent.metadata?.userId);
  const charge = typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
  if (intent.metadata?.type === PREMIUM_TYPE && Number.isInteger(userId) && !charge?.refunded) {
    await setPremium(userId, idOf(intent.customer));
  }
}
