import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase-admin';
import {
  mapStripeSubscriptionStatus,
  retrieveCustomer,
  retrieveSubscription,
  StripeSubscription,
  subscriptionPeriodEndIso,
} from '@/lib/stripe';
import { wasEventProcessed, markEventProcessed } from '@/lib/billing/webhook-events';
import {
  applyDispute,
  applyRefund,
  grantLifetimePremium,
} from '@/lib/billing/lifetime-premium';
import { isLifetimePremium } from '@/lib/billing/premium-state';
import { escapeLikePattern } from '@/lib/mass-collaboration';
import { withRoute } from '@/lib/api/route';
import { logOperation } from '@/lib/logging-helpers';

export const runtime = 'nodejs';

interface StripeEvent {
  id: string;
  type: string;
  data: {
    object: any;
  };
}

function getStripeWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret) {
    throw new Error('STRIPE_WEBHOOK_SECRET is not configured');
  }

  return secret;
}

function parseStripeSignature(signature: string): { timestamp: string | null; signatures: string[] } {
  return signature.split(',').reduce<{ timestamp: string | null; signatures: string[] }>(
    (acc, part) => {
      const [key, value] = part.split('=');

      if (key === 't') acc.timestamp = value || null;
      if (key === 'v1' && value) acc.signatures.push(value);

      return acc;
    },
    { timestamp: null, signatures: [] as string[] }
  );
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const aBuffer = Buffer.from(a, 'hex');
  const bBuffer = Buffer.from(b, 'hex');

  if (aBuffer.length !== bBuffer.length) return false;

  return crypto.timingSafeEqual(aBuffer, bBuffer);
}

function verifyStripeSignature(rawBody: string, signatureHeader: string): boolean {
  const { timestamp, signatures } = parseStripeSignature(signatureHeader);

  if (!timestamp || signatures.length === 0) return false;

  const timestampMs = Number(timestamp) * 1000;
  const fiveMinutesMs = 5 * 60 * 1000;

  if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > fiveMinutesMs) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', getStripeWebhookSecret())
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  return signatures.some(signature => timingSafeEqualHex(expected, signature));
}

async function findUserIdForSubscription(
  supabase: ReturnType<typeof createAdminSupabaseClient>,
  subscription: StripeSubscription
): Promise<number | null> {
  const metadataUserId = subscription.metadata?.userId ? Number(subscription.metadata.userId) : null;

  if (metadataUserId && Number.isInteger(metadataUserId)) {
    return metadataUserId;
  }

  const { data: userByCustomer, error: customerError } = await supabase
    .from('User')
    .select('id')
    .eq('stripeCustomerId', subscription.customer)
    .maybeSingle();

  if (customerError) throw new Error(`User lookup by customer failed: ${customerError.message}`);

  if (userByCustomer?.id) {
    return userByCustomer.id;
  }

  const customer = await retrieveCustomer(subscription.customer);

  if (!customer?.email) {
    return null;
  }

  const { data: userByEmail, error: emailError } = await supabase
    .from('User')
    .select('id')
    .ilike('email', escapeLikePattern(customer.email))
    .maybeSingle();

  if (emailError) throw new Error(`User lookup by email failed: ${emailError.message}`);

  return userByEmail?.id || null;
}

async function syncSubscription(subscription: StripeSubscription) {
  const supabase = createAdminSupabaseClient();
  const { plan, planStatus } = mapStripeSubscriptionStatus(subscription.status);
  const userId = await findUserIdForSubscription(supabase, subscription);

  if (!userId) {
    console.warn('[STRIPE WEBHOOK] Subscricao sem utilizador correspondente:', {
      subscriptionId: subscription.id,
    });
    return;
  }

  const { data: existingUser, error: existingError } = await supabase
    .from('User')
    .select('plan, planStatus, premiumUntil, stripeSubscriptionId')
    .eq('id', userId)
    .maybeSingle();

  if (existingError) throw new Error(`User lookup failed: ${existingError.message}`);
  if (!existingUser) return;

  // A previous recurring subscription can emit delayed events after the person
  // has bought the lifetime product. Do not let those revoke it.
  if (isLifetimePremium(existingUser)) {
    return;
  }

  const { error } = await supabase
    .from('User')
    .update({
      plan,
      planStatus,
      premiumUntil: subscriptionPeriodEndIso(subscription),
      stripeCustomerId: subscription.customer,
      stripeSubscriptionId: subscription.id,
      updatedAt: new Date().toISOString(),
    })
    .eq('id', userId);

  if (error) throw new Error(`Subscription sync failed: ${error.message}`);
}

async function handleCheckoutCompleted(session: any) {
  if (session.metadata?.type === 'donation') {
    return;
  }

  if (session.metadata?.type === 'premium_lifetime') {
    await grantLifetimePremium(session);
    return;
  }

  const subscriptionId = typeof session.subscription === 'string' ? session.subscription : null;
  const customerId = typeof session.customer === 'string' ? session.customer : null;
  const userId = session.metadata?.userId || session.client_reference_id;

  if (!subscriptionId || !customerId || !userId) {
    console.warn('[STRIPE WEBHOOK] Checkout sem dados suficientes:', session.id);
    return;
  }

  const subscription = await retrieveSubscription(subscriptionId);

  await syncSubscription({
    ...subscription,
    customer: customerId,
    metadata: {
      ...subscription.metadata,
      userId: String(userId),
    },
  });
}

async function handleEvent(event: StripeEvent) {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      await handleCheckoutCompleted(event.data.object);
      break;
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      // Read the current object: events can arrive late or out of order.
      await syncSubscription(await retrieveSubscription(event.data.object.id));
      break;
    case 'charge.refunded':
      await applyRefund(event.data.object);
      break;
    case 'charge.dispute.created':
    case 'charge.dispute.closed':
      await applyDispute(event.data.object);
      break;
  }
}

async function handlePOST(request: Request) {
  const signature = request.headers.get('stripe-signature');
  const rawBody = await request.text();

  if (!signature) {
    return new NextResponse('Missing signature', { status: 400 });
  }

  let eventType = 'unknown';
  try {
    if (!verifyStripeSignature(rawBody, signature)) {
      logOperation('stripe.webhook', 'rejected', { reason: 'invalid_signature' });
      return new NextResponse('Invalid signature', { status: 400 });
    }

    const event = JSON.parse(rawBody) as StripeEvent;
    eventType = event.type;

    if (await wasEventProcessed(event.id)) {
      logOperation('stripe.webhook', 'ok', { event_type: eventType, duplicate: true });
      return NextResponse.json({ received: true, duplicate: true });
    }

    await handleEvent(event);
    await markEventProcessed(event.id, event.type);
  } catch (error) {
    console.error('[STRIPE WEBHOOK] Erro ao processar evento:', error instanceof Error ? error.message : 'unknown error');
    logOperation('stripe.webhook', 'failed', { event_type: eventType }, undefined, error);
    return new NextResponse('Webhook handler failed', { status: 500 });
  }

  logOperation('stripe.webhook', 'ok', { event_type: eventType });
  return NextResponse.json({ received: true });
}

export const POST = withRoute({ auth: 'public' }, handlePOST);
