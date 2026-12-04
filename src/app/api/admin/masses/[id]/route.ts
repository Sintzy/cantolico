import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { adminSupabase } from '@/lib/supabase-admin';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { id } = await context.params;
    const { error } = await adminSupabase.from('Mass').delete().eq('id', id);
    if (error) {
      console.error('Error deleting admin mass:', { code: error.code });
      return NextResponse.json({ error: 'Erro ao apagar missa' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in admin mass deletion:', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
