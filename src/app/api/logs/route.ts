import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';

import { getClerkSession } from '@/lib/api-middleware';
import { ilikeAnyFilter, parsePagination } from '@/lib/postgrest';
// ================================================
// API PRINCIPAL DE LOGS - GET (Listar logs)
// ================================================

export async function GET(req: NextRequest) {
  try {
    const session = await getClerkSession();
    
    // Verificar se é admin ou reviewer
    if (!session || !['ADMIN', 'REVIEWER'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    
    // Parâmetros de query
    const { page, limit, offset } = parsePagination(searchParams.get('page'), searchParams.get('limit'), { defaultLimit: 50, maxLimit: 1000 });
    const search = (searchParams.get('search') || '').slice(0, 100);
    const level = searchParams.get('level') || '';
    const category = searchParams.get('category') || '';
    const userId = searchParams.get('userId') || '';
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';
    const ip = searchParams.get('ip') || '';
    const correlationId = searchParams.get('correlationId') || '';


    // Construir query
    let query = supabase
      .from('logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    // Aplicar filtros
    if (search) {
      query = query.or(ilikeAnyFilter(['message', 'user_email', 'url'], search));
    }

    if (level && level !== 'all') {
      query = query.eq('level', level);
    }

    if (category && category !== 'all') {
      query = query.eq('category', category);
    }

    if (userId) {
      query = query.eq('user_id', userId);
    }

    if (ip) {
      query = query.eq('ip_address', ip);
    }

    if (correlationId) {
      query = query.eq('correlation_id', correlationId);
    }

    if (startDate) {
      query = query.gte('created_at', startDate);
    }

    if (endDate) {
      query = query.lte('created_at', endDate);
    }

    const { data: logs, error, count } = await query;

    if (error) {
      console.error('Erro ao buscar logs:', { code: error.code });
      return NextResponse.json({ error: 'Erro ao buscar logs' }, { status: 500 });
    }

    const totalPages = Math.ceil((count || 0) / limit);

    return NextResponse.json({
      logs: logs || [],
      pagination: {
        currentPage: page,
        totalPages,
        totalCount: count || 0,
        hasNext: page < totalPages,
        hasPrev: page > 1,
        limit
      }
    });

  } catch (error) {
    console.error('Erro na API de logs:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

// ================================================
// DELETE - Apagar logs antigos (apenas admins)
// ================================================

export async function DELETE(req: NextRequest) {
  try {
    const session = await getClerkSession();
    
    // Apenas admins podem apagar logs
    if (!session || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const olderThan = searchParams.get('olderThan'); // Data ISO
    const level = searchParams.get('level'); // Nível específico
    const dryRun = searchParams.get('dryRun') === 'true'; // Apenas contar

    if (!olderThan || Number.isNaN(Date.parse(olderThan))) {
      return NextResponse.json(
        { error: 'Parâmetro olderThan é obrigatório' },
        { status: 400 }
      );
    }

    // Construir query de deleção
    let query = supabase
      .from('logs')
      .delete()
      .lt('created_at', olderThan);

    // Não apagar logs críticos e de segurança por padrão
    if (!level) {
      query = query.not('level', 'in', '(CRITICAL,SECURITY)');
    } else {
      query = query.eq('level', level);
    }

    // Se for dry run, apenas contar
    if (dryRun) {
      const countQuery = supabase
        .from('logs')
        .select('id', { count: 'exact', head: true })
        .lt('created_at', olderThan);
      
      if (!level) {
        countQuery.not('level', 'in', '(CRITICAL,SECURITY)');
      } else {
        countQuery.eq('level', level);
      }

      const { count, error } = await countQuery;
      
      if (error) {
        return NextResponse.json({ error: 'Erro ao contar logs' }, { status: 500 });
      }

      return NextResponse.json({
        dryRun: true,
        logsToDelete: count || 0,
        criteria: { olderThan, level: level || 'all except CRITICAL/SECURITY' }
      });
    }

    // Executar deleção
    const { data, error, count } = await query.select();

    if (error) {
      console.error('Erro ao apagar logs:', error);
      return NextResponse.json({ error: 'Erro ao apagar logs' }, { status: 500 });
    }

    // Log da operação de limpeza
    await supabase.from('logs').insert([{
      level: 'INFO',
      category: 'ADMIN',
      message: `Limpeza de logs executada`,
      details: {
        deletedCount: count,
        criteria: { olderThan, level },
        executedBy: session.user.email
      },
      user_id: session.user.id,
      user_email: session.user.email || undefined
    }]);

    return NextResponse.json({
      success: true,
      deletedCount: count || 0,
      message: `${count || 0} logs apagados com sucesso`
    });

  } catch (error) {
    console.error('Erro ao apagar logs:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}