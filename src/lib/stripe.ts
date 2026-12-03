const STRIPE_API_BASE = 'https://api.stripe.com/v1';

export type StripePlanStatus = 'inactive' | 'active' | 'past_due' | 'canceled';

export interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  current_period_end?: number;
  /** Newer Stripe API versions report the period on the items. */
  items?: { data?: Array<{ current_period_end?: number }> };
  metadata?: Record<string, string | undefined>;
}

export interface StripeSubscriptionList {
  data: StripeSubscription[];
}

export interface StripeCustomer {
  id: string;
  email: string | null;
}

export function subscriptionPeriodEndIso(subscription: StripeSubscription): string | null {
  const end = subscription.current_period_end ?? subscription.items?.data?.[0]?.current_period_end;
  return end ? new Date(end * 1000).toISOString() : null;
}

export function getStripeSecretKey(): string {
  const key = process.env.STRIPE_SECRET_KEY;

  if (!key) {
    throw new Error('STRIPE_SECRET_KEY is not configured');
  }

  return key;
}

/**
 * The Premium product is deliberately a one-time Stripe Price. Keeping this
 * separate from the retired recurring price variables prevents a deployment
 * from accidentally creating a subscription again.
 */
export function getStripeLifetimePriceId(): string {
  const envName = 'STRIPE_PREMIUM_LIFETIME_PRICE_ID';
  const priceId = process.env[envName];

  if (!priceId) {
    throw new Error(`${envName} is not configured`);
  }

  if (!priceId.startsWith('price_')) {
    throw new Error(`${envName} must be a one-time Stripe Price ID starting with price_, not a numeric amount`);
  }

  return priceId;
}

export function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://cantolico.pt').replace(/\/$/, '');
}

export function mapStripeSubscriptionStatus(status?: string | null): {
  plan: 'free' | 'premium';
  planStatus: StripePlanStatus;
} {
  switch (status) {
    case 'active':
    case 'trialing':
      return { plan: 'premium', planStatus: 'active' };
    case 'past_due':
      return { plan: 'premium', planStatus: 'past_due' };
    case 'canceled':
      return { plan: 'free', planStatus: 'canceled' };
    default:
      return { plan: 'free', planStatus: 'inactive' };
  }
}

const STRIPE_TIMEOUT_MS = 10_000;

export class StripeRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'StripeRequestError';
  }
}

export async function stripeRequest<T>(
  path: string,
  init: RequestInit & { form?: Record<string, string | number | boolean | null | undefined> } = {}
): Promise<T> {
  const { form, headers, ...rest } = init;
  const body = form
    ? new URLSearchParams(
        Object.entries(form)
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([key, value]) => [key, String(value)])
      )
    : undefined;

  const response = await fetch(`${STRIPE_API_BASE}${path}`, {
    signal: AbortSignal.timeout(STRIPE_TIMEOUT_MS),
    ...rest,
    method: rest.method || (body ? 'POST' : 'GET'),
    headers: {
      Authorization: `Bearer ${getStripeSecretKey()}`,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...headers,
    },
    body,
  });

  const data = await response.json();

  if (!response.ok) {
    throw new StripeRequestError(data?.error?.message || `Stripe request failed: ${response.status}`, response.status);
  }

  return data as T;
}

export async function retrieveSubscription(subscriptionId: string): Promise<StripeSubscription> {
  return stripeRequest<StripeSubscription>(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
}

export async function retrieveLatestCustomerSubscription(customerId: string): Promise<StripeSubscription | null> {
  const response = await stripeRequest<StripeSubscriptionList>(
    `/subscriptions?customer=${encodeURIComponent(customerId)}&status=all&limit=10`
  );

  return response.data.find(subscription =>
    ['active', 'trialing', 'past_due'].includes(subscription.status)
  ) || response.data[0] || null;
}

export async function retrieveCustomer(customerId: string): Promise<StripeCustomer> {
  return stripeRequest<StripeCustomer>(`/customers/${encodeURIComponent(customerId)}`);
}
