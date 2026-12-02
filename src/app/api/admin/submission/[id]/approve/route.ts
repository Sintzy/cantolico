import { NextRequest, NextResponse } from "next/server";
import { withAdminLogging } from '@/lib/api-route-wrapper';
import { getClerkSession } from '@/lib/api-middleware';
import { approveSubmission } from '@/lib/submission-approval';
import type { ApprovalOverrides } from '@/lib/song-publishing';

/** Accepts the reviewer's edits as JSON or form data. */
async function readOverrides(req: NextRequest): Promise<ApprovalOverrides> {
  if (req.headers.get('content-type')?.includes('application/json')) {
    return await req.json();
  }
  const formData = await req.formData();
  const text = (key: string) => formData.get(key)?.toString();
  const descriptions = text('fileDescriptions');
  return {
    title: text('title') ?? '',
    author: text('author') ?? null,
    markdown: text('markdown'),
    spotifyLink: text('spotifyLink'),
    youtubeLink: text('youtubeLink'),
    instrument: text('instrument') ?? '',
    capo: text('capo'),
    moments: text('moments') ?? '[]',
    tags: text('tags'),
    fileDescriptions: descriptions ? JSON.parse(descriptions) : {},
  };
}

async function POSTHandler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getClerkSession();
  if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
    return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
  }

  let overrides: ApprovalOverrides;
  try {
    overrides = await readOverrides(req);
    if (!overrides || typeof overrides !== 'object') throw new Error('invalid');
  } catch {
    return NextResponse.json({ error: 'Formato de pedido inválido' }, { status: 400 });
  }

  const { id } = await params;
  return approveSubmission(id, session, {
    ...overrides,
    title: overrides.title ?? '',
    instrument: overrides.instrument ?? '',
    moments: overrides.moments ?? [],
  });
}

export const POST = withAdminLogging(POSTHandler as any);
