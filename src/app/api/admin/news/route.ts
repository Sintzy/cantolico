import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase } from '@/lib/supabase-admin';
import { titleToSlug } from '@/lib/slugs';

import { requireAdmin } from '@/lib/admin-auth';
async function generateUniqueNewsSlug(title: string) {
  const baseSlug = titleToSlug(title);
  if (!baseSlug) {
    return null;
  }

  for (let counter = 0; counter < 100; counter += 1) {
    const candidate = counter ? `${baseSlug}-${counter}` : baseSlug;
    const { data, error } = await adminSupabase
      .from('News')
      .select('id')
      .eq('slug', candidate)
      .limit(1);

    if (error) throw new Error(`News slug lookup failed: ${error.message}`);
    if (!data?.length) return candidate;
  }

  return `${baseSlug}-${Date.now()}`;
}

export async function GET() {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { data, error } = await adminSupabase
      .from('News')
      .select('id, title, slug, summary, coverImageUrl, isPublished, publishedAt, createdAt')
      .order('createdAt', { ascending: false })
      .limit(500);

    if (error) {
      return NextResponse.json({ error: 'Erro ao carregar notícias' }, { status: 500 });
    }

    return NextResponse.json(data || []);
  } catch (error) {
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { error: authError, session } = await requireAdmin();
    if (authError) return authError;

    const body = await request.json().catch(() => null);
    const {
      title,
      summary,
      content,
      coverImageUrl,
      isPublished,
      publishedAt
    } = body || {};

    if (typeof title !== 'string' || typeof content !== 'string' || !title.trim() || !content.trim()) {
      return NextResponse.json({ error: 'Título e conteúdo são obrigatórios' }, { status: 400 });
    }

    const requested = publishedAt ? new Date(publishedAt) : new Date();
    if (isPublished && Number.isNaN(requested.getTime())) {
      return NextResponse.json({ error: 'Data de publicação inválida' }, { status: 400 });
    }
    const publishDate = isPublished ? requested.toISOString() : null;

    const slug = await generateUniqueNewsSlug(title);
    if (!slug) {
      return NextResponse.json({ error: 'Título inválido' }, { status: 400 });
    }

    const { data, error } = await adminSupabase
      .from('News')
      .insert({
        title,
        slug,
        summary: summary || null,
        content,
        coverImageUrl: coverImageUrl || null,
        isPublished: !!isPublished,
        publishedAt: publishDate,
        createdById: session!.user.id
      })
      .select('id, title, slug, summary, coverImageUrl, isPublished, publishedAt, createdAt')
      .single();

    if (error || !data) {
      console.error('[ADMIN_NEWS_CREATE]', { code: error?.code });
      return NextResponse.json({ error: 'Erro ao criar notícia' }, { status: error?.code === '23505' ? 409 : 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
