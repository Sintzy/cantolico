import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logApiRequestError } from '@/lib/logging-helpers';
import { requireAdmin } from '@/lib/admin-auth';
import { errorResponse } from '@/lib/auth/http';
import { pickBannerFields } from '@/lib/banner-input';

type RouteContext = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: 'Banner não encontrado' }, { status: 404 });

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { id } = await context.params;
    const { data: banner, error } = await supabase
      .from('Banner')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`Banner lookup failed: ${error.message}`);
    return banner ? NextResponse.json(banner) : notFound();
  } catch (error) {
    return errorResponse(error, 'ADMIN_BANNER');
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { id } = await context.params;
    const fields = pickBannerFields(await request.json().catch(() => null));
    if (!Object.keys(fields).length) {
      return NextResponse.json({ error: 'Nenhum dado para atualizar' }, { status: 400 });
    }
    const { data: updated, error } = await supabase
      .from('Banner')
      .update(fields)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) {
      return NextResponse.json({ error: 'Erro ao atualizar banner' }, { status: 500 });
    }
    return updated ? NextResponse.json(updated) : notFound();
  } catch (error) {
    return errorResponse(error, 'ADMIN_BANNER');
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { id } = await context.params;
    const { data: deleted, error } = await supabase
      .from('Banner')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) {
      await logApiRequestError({
        method: 'DELETE',
        url: `/api/admin/banners/${id}`,
        status_code: 500,
        error: { error_message: error.message, error_code: error.code }
      });
      return NextResponse.json({ error: 'Erro ao eliminar banner' }, { status: 500 });
    }

    return deleted?.length ? NextResponse.json({ success: true }) : notFound();
  } catch (error) {
    return errorResponse(error, 'ADMIN_BANNER');
  }
}
