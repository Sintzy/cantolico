import { NextRequest, NextResponse } from 'next/server';
import { withAdminProtection } from '@/lib/enhanced-api-protection';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { mirrorRole } from '@/lib/auth/admins';
import { fetchClerkUser, isClerkUserId, mergeClerkMetadata, primaryVerifiedEmail } from '@/lib/auth/clerk-api';
import { errorResponse } from '@/lib/auth/http';
import { parseRole, type UserRole } from '@/lib/auth/roles';
import { escapeLikePattern } from '@/lib/mass-collaboration';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export const POST = withAdminProtection<any>(async (request: NextRequest, session) => {
  try {
    const body = await request.json().catch(() => null);
    const clerkUserId = typeof body?.clerkUserId === 'string' ? body.clerkUserId.trim() : '';
    if (!isClerkUserId(clerkUserId)) return fail('clerkUserId inválido', 400);

    const clerkUser = await fetchClerkUser(clerkUserId);
    if (!clerkUser) return fail('Utilizador não encontrado no Clerk', 404);

    const email = primaryVerifiedEmail(clerkUser);
    if (!email) return fail('Utilizador no Clerk não tem um email principal verificado', 400);

    const name = [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(' ') || null;
    const image = clerkUser.image_url || null;

    // Two separate lookups: values are never concatenated into a filter expression.
    let lookup = await supabase.from('User').select('id, role, clerkUserId').eq('clerkUserId', clerkUserId).maybeSingle();
    if (!lookup.error && !lookup.data) {
      lookup = await supabase.from('User').select('id, role, clerkUserId').ilike('email', escapeLikePattern(email)).maybeSingle();
    }
    if (lookup.error) throw new Error(`User lookup failed: ${lookup.error.message}`);
    const existing = lookup.data;

    if (existing?.clerkUserId && existing.clerkUserId !== clerkUserId) {
      return fail('Este email já está ligado a outra conta Clerk', 409);
    }

    // Clerk is authoritative; the database role only seeds accounts that have none there.
    const role: UserRole = parseRole(clerkUser.public_metadata?.role) ?? parseRole(existing?.role) ?? 'USER';
    if (role === 'SUPER_ADMIN' && session.user.actualRole !== 'SUPER_ADMIN') {
      return fail('Apenas um super administrador pode sincronizar esta conta', 403);
    }

    const now = new Date().toISOString();
    let userId: number;

    if (existing) {
      const { error } = await supabase
        .from('User')
        .update({ clerkUserId, name, image, updatedAt: now })
        .eq('id', existing.id);
      if (error) throw new Error(`User update failed: ${error.message}`);
      userId = existing.id;
    } else {
      const { data: created, error } = await supabase
        .from('User')
        .insert({ clerkUserId, email, name, image, role: 'USER', emailVerified: now, createdAt: now, updatedAt: now })
        .select('id')
        .single();
      if (error || !created) throw new Error(`User creation failed: ${error?.message}`);
      userId = created.id;
    }

    let warning: string | undefined;
    try {
      await mergeClerkMetadata(clerkUserId, { publicMetadata: { role, supabaseUserId: userId } });
    } catch (error) {
      console.error('[SYNC_FROM_CLERK] Metadata update failed:', error instanceof Error ? error.message : 'unknown error');
      warning = 'Utilizador sincronizado mas metadata do Clerk falhou';
    }
    if (!await mirrorRole(userId, role)) warning ??= 'A role não foi copiada para a base de dados';

    return NextResponse.json({
      success: true,
      userId,
      email,
      role,
      action: existing ? 'updated' : 'created',
      warning,
    });
  } catch (error) {
    return errorResponse(error, 'SYNC_FROM_CLERK', 'Erro ao sincronizar utilizador');
  }
}, {
  requiredRole: 'ADMIN',
  logAction: 'admin_sync_clerk_user',
  actionDescription: 'Sincronizar utilizador do Clerk',
});
