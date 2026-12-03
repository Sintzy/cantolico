import { NextRequest } from "next/server";
import { approveSubmission } from '@/lib/submission-approval';
import type { ClerkSession } from '@/lib/api-middleware';
import { withRoute } from '@/lib/api/route';
import { denyAll } from '@/lib/admin-auth';

const STAFF_ONLY = denyAll({ status: 403, error: 'Acesso negado' });

async function POSTHandler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
  session: ClerkSession,
) {
  const { id } = await params;
  return approveSubmission(id, session);
}

export const POST = withRoute({ auth: 'reviewer', deny: STAFF_ONLY }, POSTHandler);
