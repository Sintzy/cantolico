import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { errorResponse } from '@/lib/auth/http';
import { createAdminSupabaseClient } from '@/lib/supabase-admin';
import { getAppUrl, stripeRequest } from '@/lib/stripe';

interface StripePortalSession {
  id: string;
  url: string;
}

export async function POST() {
  try {
    const user = await getAuthenticatedUser();

    if (!user) {
      return NextResponse.json({ error: 'Login necessario' }, { status: 401 });
    }

    const supabase = createAdminSupabaseClient();
    const { data: dbUser, error } = await supabase
      .from('User')
      .select('stripeCustomerId')
      .eq('id', user.supabaseUserId)
      .single();

    if (error || !dbUser?.stripeCustomerId) {
      return NextResponse.json({ error: 'Subscricao Stripe nao encontrada' }, { status: 404 });
    }

    const session = await stripeRequest<StripePortalSession>('/billing_portal/sessions', {
      form: {
        customer: dbUser.stripeCustomerId,
        return_url: `${getAppUrl()}/pricing`,
      },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    return errorResponse(error, 'STRIPE_PORTAL', 'Nao foi possivel abrir o portal de pagamentos');
  }
}
