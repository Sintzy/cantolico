import { NextRequest, NextResponse } from "next/server";
import { adminSupabase as supabase } from "@/lib/supabase-admin";
import { isUuid } from "@/lib/postgrest";

import { getClerkSession } from '@/lib/api-middleware';
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
      return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
    }

    const { id } = await params;
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });
    }

    // Buscar a submissão com dados do submissor (apenas campos necessários)
    const { data: submission, error } = await supabase
      .from('SongSubmission')
      .select(`
        id,
        title,
        author,
        tempText,
        spotifyLink,
        youtubeLink,
        mainInstrument,
        capo,
        moment,
        tags,
        type,
        status,
        submitterId,
        createdAt,
        submitter:User!SongSubmission_submitterId_fkey (
          id,
          name,
          email,
          role
        )
      `)
      .eq('id', id)
      .single();

    if (error || !submission) {
      console.error('Error fetching submission:', { code: error?.code });
      return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });
    }

    // Buscar dados de moderação do submissor
    let moderationData = null;
    let moderationHistory: any[] = [];
    const submitter = submission.submitter as unknown as { id: string; name: string; email: string; role: string } | null;

    if (submitter?.id) {
      // Moderação atual
      const { data: currentModeration } = await supabase
        .from('UserModeration')
        .select(`
          id,
          status,
          type,
          reason,
          moderatorNote,
          moderatedAt,
          expiresAt,
          moderatedById
        `)
        .eq('userId', submitter.id)
        .order('moderatedAt', { ascending: false })
        .limit(1)
        .single();

      moderationData = currentModeration;

      // Histórico de moderação
      const { data: history } = await supabase
        .from('UserModeration')
        .select(`
          id,
          status,
          type,
          reason,
          moderatorNote,
          moderatedAt,
          expiresAt,
          moderatedById
        `)
        .eq('userId', submitter.id)
        .order('moderatedAt', { ascending: false });

      // UserModeration has no foreign key to User, so moderator names are looked up separately.
      const moderatorIds = [...new Set((history || []).map((entry: any) => entry.moderatedById).filter(Boolean))];
      const { data: moderators } = moderatorIds.length
        ? await supabase.from('User').select('id, name').in('id', moderatorIds)
        : { data: [] as Array<{ id: number; name: string | null }> };
      const names = new Map((moderators || []).map((moderator: any) => [moderator.id, moderator.name]));
      const withModerator = (entry: any) => entry && {
        ...entry,
        moderatedBy: names.has(entry.moderatedById) ? { name: names.get(entry.moderatedById) } : null,
      };

      moderationData = withModerator(moderationData);
      moderationHistory = (history || []).map(withModerator);
    }

    // Montar resposta com dados completos
    const response = {
      ...submission,
      submitter: {
        ...submitter,
        currentModeration: moderationData,
        moderationHistory: moderationHistory
      }
    };

    return NextResponse.json(response);

  } catch (error) {
    console.error('Error in submission API:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
