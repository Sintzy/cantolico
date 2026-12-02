import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase-admin";
import { getClerkSession } from "@/lib/api-middleware";
import { ilikeAnyFilter, parsePagination } from "@/lib/postgrest";

const SORTABLE = new Set(["createdAt", "title", "status", "type"]);
const STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);
const TYPES = new Set(["ACORDES", "PARTITURA"]);
const INSTRUMENTS = new Set(["ORGAO", "GUITARRA", "PIANO", "CORO", "OUTRO"]);

// /api/admin/submissions?page=1&limit=20&q=&status=
export async function GET(req: NextRequest) {
  try {
    const session = await getClerkSession();
    
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
      return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim().slice(0, 100);
    // The review page asks for up to 1000 rows to compute its totals.
    const { page, limit, offset: skip } = parsePagination(searchParams.get("page"), searchParams.get("limit"), { maxLimit: 1000 });

    // Filter parameters
    const status = searchParams.get("status");
    const type = searchParams.get("type");
    const instrument = searchParams.get("instrument");

    // Sort parameters
    const requestedSort = searchParams.get("sortBy") || "createdAt";
    const sortBy = SORTABLE.has(requestedSort) ? requestedSort : "createdAt";
    const sortOrder = searchParams.get("sortOrder") || "desc";

    // Build optimized query - apply filters at database level
    let query = adminSupabase
      .from('SongSubmission')
      .select(`
        id,
        title,
        status,
        type,
        mainInstrument,
        tags,
        createdAt,
        submitterId,
        submitter:User!SongSubmission_submitterId_fkey (
          id,
          name,
          email,
          role
        )
      `, { count: 'exact' });

    // Apply filters at database level (more efficient)
    if (q) {
      const titleFilter = ilikeAnyFilter(['title'], q);
      // The tag clause is added only for plain words, so it cannot alter the filter.
      const tag = /^[\p{L}\p{N} _-]+$/u.test(q) ? `,tags.cs.{"${q.toLowerCase()}"}` : '';
      query = query.or(titleFilter + tag);
    }
    
    if (status && STATUSES.has(status)) {
      query = query.eq('status', status);
    }
    
    if (type && TYPES.has(type)) {
      query = query.eq('type', type);
    }
    
    if (instrument && INSTRUMENTS.has(instrument)) {
      query = query.eq('mainInstrument', instrument);
    }

    // Apply sorting and pagination at database level
    const ascending = sortOrder === "asc";
    query = query.order(sortBy, { ascending }).range(skip, skip + limit - 1);

    const { data: rawSubmissions, error, count: total } = await query;

    if (error) {
      console.error('Error fetching submissions:', { code: error.code });
      return NextResponse.json({ error: 'Erro ao buscar submissões' }, { status: 500 });
    }

    // Bulk fetch moderation data only for submissions on this page
    const submitterIds = (rawSubmissions || [])
      .map((s: any) => s.submitter?.id)
      .filter(Boolean);
    
    let moderationByUser = new Map();
    if (submitterIds.length > 0) {
      const { data: moderationRecords, error: moderationError } = await adminSupabase
        .from('UserModeration')
        .select(`
          userId,
          id,
          status,
          type,
          reason,
          moderatorNote,
          moderatedAt,
          expiresAt,
          moderatedById
        `)
        .in('userId', submitterIds)
        .order('moderatedAt', { ascending: false });

      if (moderationError) console.error('Error fetching moderation records:', { code: moderationError.code });

      // Group by userId (latest only)
      moderationRecords?.forEach((mod: any) => {
        if (!moderationByUser.has(mod.userId)) {
          moderationByUser.set(mod.userId, mod);
        }
      });
    }

    // Enrich submissions with moderation data
    const submissions = (rawSubmissions || []).map((submission: any) => ({
      ...submission,
      submitter: {
        ...submission.submitter,
        currentModeration: submission.submitter?.id 
          ? moderationByUser.get(submission.submitter.id) || null
          : null
      }
    }));

    const totalPages = Math.ceil((total || 0) / limit);

    return NextResponse.json({ 
      submissions, 
      totalPages,
      totalItems: total || 0,
      total: total || 0,
      page,
      limit,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1
    });

  } catch (error) {
    console.error('Error in admin submissions API:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
