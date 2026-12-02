import { NextRequest, NextResponse } from "next/server";
import { withAdminLogging } from '@/lib/api-route-wrapper';
import { getClerkSession } from '@/lib/api-middleware';
import { approveSubmission } from '@/lib/submission-approval';

async function POSTHandler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getClerkSession();
  if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
    return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
  }

  const { id } = await params;
  return approveSubmission(id, session);
}

export const POST = withAdminLogging(POSTHandler as any);
