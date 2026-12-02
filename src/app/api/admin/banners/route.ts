import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logApiRequestError, toErrorContext } from '@/lib/logging-helpers';
import { randomUUID } from 'crypto';
import { requireAdmin } from '@/lib/admin-auth';
import { errorResponse } from '@/lib/auth/http';
import { pickBannerFields } from '@/lib/banner-input';

export async function GET() {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    // Buscar banners com dados do criador (usando createdById)
    const { data: banners, error } = await supabase
      .from('Banner')
      .select(`
        *,
        user:User!Banner_createdById_fkey(
          id,
          name,
          email,
          image
        )
      `)
      .order('priority', { ascending: false })
      .order('createdAt', { ascending: false })
      .limit(500);
    if (error) {
      return NextResponse.json({ error: 'Erro ao buscar banners' }, { status: 500 });
    }
    return NextResponse.json(banners || []);
  } catch (error) {
    return errorResponse(error, 'ADMIN_BANNERS');
  }
}

export async function POST(request: NextRequest) {
  try {
    const { error: authError, session } = await requireAdmin();
    if (authError) return authError;

    const fields = pickBannerFields(await request.json().catch(() => null));

    if (!fields.title || !fields.message || !fields.type) {
      return NextResponse.json({ error: 'Título, mensagem e tipo são obrigatórios' }, { status: 400 });
    }

    const { data: created, error } = await supabase
      .from('Banner')
      .insert({ ...fields, id: randomUUID(), createdById: session!.user.id })
      .select()
      .single();

    if (error || !created) {
      logApiRequestError({
        method: request.method,
        url: request.url,
        path: '/api/admin/banners',
        status_code: 500,
        error: toErrorContext(error)
      });
      return NextResponse.json({ error: 'Erro ao criar banner' }, { status: 500 });
    }

    return NextResponse.json(created);
  } catch (error) {
    return errorResponse(error, 'ADMIN_BANNERS');
  }
}
