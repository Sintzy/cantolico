import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';

import { getClerkSession } from '@/lib/api-middleware';
import { isSafeId } from '@/lib/postgrest';
// ================================================
// API PARA LOG ESPECÍFICO - GET
// ================================================

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = await getClerkSession();
    
    // Verificar autorização
    if (!session || !['ADMIN', 'REVIEWER'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const logId = id;
    if (!isSafeId(logId)) {
      return NextResponse.json({ error: 'Log não encontrado' }, { status: 404 });
    }

    // Buscar log específico
    const { data: log, error } = await supabase
      .from('logs')
      .select('*')
      .eq('id', logId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: 'Log não encontrado' }, { status: 404 });
      }
      console.error('Erro ao buscar log:', error);
      return NextResponse.json({ error: 'Erro ao buscar log' }, { status: 500 });
    }

    // Buscar logs relacionados (correlation_id)
    let relatedLogs: any[] = [];
    if (log.correlation_id) {
      const { data: related } = await supabase
        .from('logs')
        .select('id, level, category, message, created_at, user_email')
        .eq('correlation_id', log.correlation_id)
        .neq('id', logId)
        .order('created_at', { ascending: true })
        .limit(10);
      
      relatedLogs = related || [];
    }

    // Buscar alertas de segurança associados (agora armazenados como logs com tag 'security')
    const alertsBy = (column: 'parent_log_id' | 'correlation_id', value: string) => supabase
      .from('logs')
      .select('*')
      .eq(column, value)
      .contains('tags', ['security'])
      .order('created_at', { ascending: false })
      .limit(50);
    const alertResults = await Promise.all([
      alertsBy('parent_log_id', logId),
      ...(log.correlation_id ? [alertsBy('correlation_id', log.correlation_id)] : []),
    ]);
    const securityAlerts = [...new Map(
      alertResults.flatMap((result) => result.data || []).map((alert: any) => [alert.id, alert]),
    ).values()];

    // Log da visualização
    await supabase.from('logs').insert([{
      level: 'INFO',
      category: 'ADMIN',
      message: `Log visualizado: ${logId}`,
      details: {
        viewedLogLevel: log.level,
        viewedLogCategory: log.category,
        hasSecurityAlerts: securityAlerts.length > 0
      },
      user_id: session.user.id,
      user_email: session.user.email || undefined,
      correlation_id: log.correlation_id
    }]);

    return NextResponse.json({
      log,
      relatedLogs,
      securityAlerts
    });

  } catch (error) {
    console.error('Erro na API de log específico:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

// ================================================
// PATCH - Atualizar log (apenas para arquivar)
// ================================================

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = await getClerkSession();
    
    // Apenas admins podem atualizar logs
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const logId = id;
    const updates = await req.json().catch(() => null);
    if (!isSafeId(logId) || !updates || typeof updates !== 'object') {
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
    }
    if (
      updates.tags !== undefined
      && (!Array.isArray(updates.tags) || updates.tags.length > 20
        || updates.tags.some((tag: unknown) => typeof tag !== 'string' || tag.length > 60))
    ) {
      return NextResponse.json({ error: 'Etiquetas inválidas' }, { status: 400 });
    }
    if (updates.archived !== undefined && typeof updates.archived !== 'boolean') {
      return NextResponse.json({ error: 'Valor inválido' }, { status: 400 });
    }

    // Apenas permitir campos específicos para atualização
    const allowedFields = ['archived', 'tags'];
    const filteredUpdates = Object.keys(updates)
      .filter(key => allowedFields.includes(key))
      .reduce((obj, key) => {
        obj[key] = updates[key];
        return obj;
      }, {} as any);

    if (Object.keys(filteredUpdates).length === 0) {
      return NextResponse.json(
        { error: 'Nenhum campo válido para atualização' },
        { status: 400 }
      );
    }

    // Atualizar log
    const { data, error } = await supabase
      .from('logs')
      .update(filteredUpdates)
      .eq('id', logId)
      .select()
      .single();

    if (error) {
      console.error('Erro ao atualizar log:', error);
      return NextResponse.json({ error: 'Erro ao atualizar log' }, { status: 500 });
    }

    // Log da atualização
    await supabase.from('logs').insert([{
      level: 'INFO',
      category: 'ADMIN',
      message: `Log atualizado: ${logId}`,
      details: {
        updates: filteredUpdates,
        updatedBy: session.user.email
      },
      user_id: session.user.id,
      user_email: session.user.email
    }]);

    return NextResponse.json({
      success: true,
      log: data,
      message: 'Log atualizado com sucesso'
    });

  } catch (error) {
    console.error('Erro ao atualizar log:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}