/**
 * Stripe event de-duplication. Tolerates the `StripeWebhookEvent` table not
 * existing yet (see supabase/migrations/20261202000000_add_stripe_webhook_events.sql):
 * the handlers are idempotent, so processing twice is then merely redundant.
 */
import { adminSupabase } from '@/lib/supabase-admin';

const TABLE = 'StripeWebhookEvent';
const isMissingTable = (code?: string) => code === '42P01' || code === 'PGRST205';

export async function wasEventProcessed(eventId: string): Promise<boolean> {
  const { data, error } = await adminSupabase.from(TABLE).select('id').eq('id', eventId).limit(1);
  if (error) {
    if (!isMissingTable(error.code)) console.error('[STRIPE WEBHOOK] Event lookup failed:', { code: error.code });
    return false;
  }
  return Boolean(data?.length);
}

export async function markEventProcessed(eventId: string, type: string): Promise<void> {
  const { error } = await adminSupabase.from(TABLE).upsert({ id: eventId, type }, { onConflict: 'id', ignoreDuplicates: true });
  if (error && !isMissingTable(error.code)) {
    console.error('[STRIPE WEBHOOK] Event record failed:', { code: error.code });
  }
}
