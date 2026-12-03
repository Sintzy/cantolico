/** Pure interpretation of Stripe payment objects. */

export interface PaymentIntentSnapshot {
  id: string;
  status: string;
  customer?: string | { id?: string } | null;
  metadata?: Record<string, string | undefined>;
  latest_charge?: string | { refunded?: boolean; disputed?: boolean } | null;
}

/** Succeeded and neither fully refunded nor disputed. */
export function paymentStillStands(intent: PaymentIntentSnapshot): boolean {
  if (intent.status !== 'succeeded') return false;
  const charge = typeof intent.latest_charge === 'object' ? intent.latest_charge : null;
  return !charge?.refunded && !charge?.disputed;
}

/** `warning_*` statuses are card-network inquiries: no money has been taken back. */
export function disputeOutcome(status: string): 'revoke' | 'restore' | 'ignore' {
  if (status === 'won' || status === 'warning_closed') return 'restore';
  if (status.startsWith('warning_')) return 'ignore';
  return 'revoke';
}
