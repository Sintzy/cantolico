import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminSupabase } from '@/lib/supabase-admin';
import { withRoute } from '@/lib/api/route';

type RouteContext = { params: Promise<{ id: string }> };

const idSchema = z.string().uuid();

function validId(context: RouteContext) {
  return context.params.then(({ id }) => idSchema.safeParse(id));
}

// A credencial fica registada para auditoria; DELETE é semanticamente uma revogação.
export const DELETE = withRoute({
  auth: 'admin',
  audit: { action: 'partner_api_key_revoke', description: 'Revogação de uma credencial da API de parceiros' },
}, async (_request: NextRequest, context: RouteContext) => {
  const parsedId = await validId(context);
  if (!parsedId.success) return NextResponse.json({ error: 'Credencial inválida.' }, { status: 422 });

  const { data, error } = await adminSupabase
    .from('PartnerApiKey')
    .update({ isActive: false, updatedAt: new Date().toISOString() })
    .eq('id', parsedId.data)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[ADMIN_PARTNER_API_KEYS_REVOKE]', { code: error?.code });
    return NextResponse.json({ error: 'Não foi possível revogar a credencial.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Credencial não encontrada.' }, { status: 404 });

  return new NextResponse(null, { status: 204 });
});
