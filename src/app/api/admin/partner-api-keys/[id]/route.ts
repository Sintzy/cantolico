import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminSupabase } from '@/lib/supabase-admin';
import { withRoute } from '@/lib/api/route';

type RouteContext = { params: Promise<{ id: string }> };

const idSchema = z.string().uuid();
const updateKeySchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  rateLimit: z.coerce.number().int().min(1).max(10_000).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  isActive: z.boolean().optional(),
}).refine(value => Object.keys(value).length > 0, 'Indica pelo menos uma alteração.');

function validId(context: RouteContext) {
  return context.params.then(({ id }) => idSchema.safeParse(id));
}

export const PATCH = withRoute({
  auth: 'admin',
  audit: { action: 'partner_api_key_update', description: 'Atualização ou revogação de uma credencial da API de parceiros' },
}, async (request: NextRequest, context: RouteContext) => {
  const parsedId = await validId(context);
  if (!parsedId.success) return NextResponse.json({ error: 'Credencial inválida.' }, { status: 422 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'O corpo do pedido deve ser JSON válido.' }, { status: 400 });
  }
  const parsed = updateKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Os dados da credencial não são válidos.', details: parsed.error.flatten().fieldErrors },
      { status: 422 },
    );
  }

  const { data, error } = await adminSupabase
    .from('PartnerApiKey')
    .update({ ...parsed.data, updatedAt: new Date().toISOString() })
    .eq('id', parsedId.data)
    .select('id,name,keyPrefix,scopes,rateLimit,isActive,expiresAt,lastUsedAt,createdAt,updatedAt')
    .maybeSingle();

  if (error) {
    console.error('[ADMIN_PARTNER_API_KEYS_UPDATE]', { code: error?.code });
    return NextResponse.json({ error: 'Não foi possível atualizar a credencial.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Credencial não encontrada.' }, { status: 404 });

  return NextResponse.json({ data });
});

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
