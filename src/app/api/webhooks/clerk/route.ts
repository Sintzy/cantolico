import { Webhook } from 'svix';
import { WebhookEvent } from '@clerk/nextjs/server';
import { createAdminSupabaseClient } from '@/lib/supabase-admin';
import { sendWelcomeEmail } from '@/lib/email';
import { deleteUserAccount } from '@/lib/auth/account-deletion-service';
import { mirrorRole } from '@/lib/auth/admins';
import { fetchClerkUser, invalidateClerkUser, mergeClerkMetadata, primaryVerifiedEmail } from '@/lib/auth/clerk-api';
import { hasRole, parseRole } from '@/lib/auth/roles';
import { escapeLikePattern, normalizeEmail } from '@/lib/mass-collaboration';
import { withRoute } from '@/lib/api/route';
import { logOperation } from '@/lib/logging-helpers';

export const runtime = 'nodejs';

type Supabase = ReturnType<typeof createAdminSupabaseClient>;

const ok = () => new Response('OK', { status: 200 });

async function syncMetadata(clerkUserId: string, metadata: Record<string, unknown>) {
  // A failure throws, so Clerk retries the delivery.
  await mergeClerkMetadata(clerkUserId, { publicMetadata: metadata });
}

async function findByClerkId(supabase: Supabase, clerkUserId: string) {
  const { data, error } = await supabase
    .from('User')
    .select('id, email, role')
    .eq('clerkUserId', clerkUserId)
    .maybeSingle();
  if (error) throw new Error(`User lookup failed: ${error.message}`);
  return data;
}

async function createOrLink(supabase: Supabase, clerkUserId: string) {
  // Current state from Clerk, not the (possibly stale or out of order) payload.
  const clerkUser = await fetchClerkUser(clerkUserId);
  if (!clerkUser) return;

  const linked = await findByClerkId(supabase, clerkUserId);
  if (linked) {
    await syncMetadata(clerkUserId, {
      supabaseUserId: linked.id,
      ...(clerkUser.public_metadata?.role ? {} : { role: 'USER' }),
    });
    return;
  }

  const verified = primaryVerifiedEmail(clerkUser);
  const primary = clerkUser.email_addresses?.find(item => item.id === clerkUser.primary_email_address_id);
  const email = verified ?? normalizeEmail(primary?.email_address);
  if (!email) return;

  const name = [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(' ') || null;
  const now = new Date().toISOString();

  const { data: existing, error: existingError } = await supabase
    .from('User')
    .select('id, role, clerkUserId')
    .ilike('email', escapeLikePattern(email))
    .maybeSingle();
  if (existingError) throw new Error(`User lookup failed: ${existingError.message}`);

  if (existing) {
    // Linking hands over the legacy account: require proof of the address, and
    // never do it automatically for privileged accounts.
    if (existing.clerkUserId || !verified || hasRole(existing.role, 'REVIEWER')) {
      console.warn('[CLERK WEBHOOK] Conta existente não associada automaticamente', { userId: existing.id });
      return;
    }
    const { error } = await supabase
      .from('User')
      .update({ clerkUserId, image: clerkUser.image_url || undefined, updatedAt: now })
      .eq('id', existing.id)
      .is('clerkUserId', null);
    if (error) throw new Error(`User link failed: ${error.message}`);
    await syncMetadata(clerkUserId, {
      supabaseUserId: existing.id,
      role: parseRole(clerkUser.public_metadata?.role) ?? parseRole(existing.role) ?? 'USER',
    });
    return;
  }

  const role = parseRole(clerkUser.public_metadata?.role) ?? 'USER';
  const { data: created, error } = await supabase
    .from('User')
    .insert({
      clerkUserId,
      email,
      name,
      image: clerkUser.image_url,
      role: 'USER',
      emailVerified: verified ? now : null,
      createdAt: now,
      updatedAt: now,
    })
    .select('id')
    .single();
  if (error || !created) throw new Error(`User creation failed: ${error?.message}`);

  if (role !== 'USER') await mirrorRole(created.id, role);
  await syncMetadata(clerkUserId, { supabaseUserId: created.id, role });

  if (verified && name) {
    try {
      await sendWelcomeEmail(name, verified);
    } catch (emailError) {
      console.error('[CLERK WEBHOOK] Erro ao enviar email:', emailError instanceof Error ? emailError.message : 'unknown error');
    }
  }
}

/** Collaborations are keyed by email, so they follow a verified address change. */
async function moveMemberships(supabase: Supabase, from: string, to: string) {
  for (const table of ['PlaylistMember', 'MassMember']) {
    const { data, error } = await supabase.from(table).select('id').ilike('userEmail', escapeLikePattern(from));
    if (error) throw new Error(`${table} lookup failed: ${error.message}`);
    for (const row of data ?? []) {
      const { error: updateError } = await supabase.from(table).update({ userEmail: to }).eq('id', row.id);
      if (!updateError) continue;
      // The new address already has this membership: drop the old one.
      if (updateError.code !== '23505') throw new Error(`${table} move failed: ${updateError.message}`);
      const { error: deleteError } = await supabase.from(table).delete().eq('id', row.id);
      if (deleteError) throw new Error(`${table} cleanup failed: ${deleteError.message}`);
    }
  }
}

async function update(supabase: Supabase, clerkUserId: string) {
  invalidateClerkUser(clerkUserId);
  const clerkUser = await fetchClerkUser(clerkUserId);
  if (!clerkUser) return;
  const user = await findByClerkId(supabase, clerkUserId);
  if (!user) return createOrLink(supabase, clerkUserId);

  const name = [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(' ') || null;
  const changes: Record<string, unknown> = { name, image: clerkUser.image_url, updatedAt: new Date().toISOString() };

  const email = primaryVerifiedEmail(clerkUser);
  const previous = normalizeEmail(user.email);
  if (email && email !== previous) {
    const { data: taken, error } = await supabase
      .from('User').select('id').ilike('email', escapeLikePattern(email)).neq('id', user.id).limit(1);
    if (error) throw new Error(`Email lookup failed: ${error.message}`);
    if (taken?.length) {
      console.warn('[CLERK WEBHOOK] Novo email já pertence a outra conta', { userId: user.id });
    } else {
      // Memberships first: if this fails the old address is still on the row for the retry.
      if (previous) await moveMemberships(supabase, previous, email);
      changes.email = email;
      changes.emailVerified = new Date().toISOString();
    }
  }

  const { error } = await supabase.from('User').update(changes).eq('id', user.id);
  if (error) throw new Error(`User update failed: ${error.message}`);

  const role = parseRole(clerkUser.public_metadata?.role);
  if (role && role !== user.role) await mirrorRole(user.id, role);
}

async function handlePOST(req: Request) {
  const secret = process.env.CLERK_WEBHOOK_SECRET;

  if (!secret) {
    console.error('[CLERK WEBHOOK] CLERK_WEBHOOK_SECRET nao configurado');
    logOperation('clerk.webhook', 'failed', { reason: 'not_configured' });
    return new Response('Webhook secret not configured', { status: 500 });
  }

  const svixHeaders = {
    'svix-id': req.headers.get('svix-id') ?? '',
    'svix-timestamp': req.headers.get('svix-timestamp') ?? '',
    'svix-signature': req.headers.get('svix-signature') ?? '',
  };

  if (Object.values(svixHeaders).some(value => !value)) {
    return new Response('Missing svix headers', { status: 400 });
  }

  // The signature covers the exact bytes received.
  const rawBody = await req.text();
  let evt: WebhookEvent;

  try {
    evt = new Webhook(secret).verify(rawBody, svixHeaders) as WebhookEvent;
  } catch {
    console.warn('[CLERK WEBHOOK] Verificacao falhou');
    logOperation('clerk.webhook', 'rejected', { reason: 'invalid_signature' });
    return new Response('Webhook verification failed', { status: 400 });
  }

  try {
    const supabase = createAdminSupabaseClient();

    switch (evt.type) {
      case 'user.created':
        await createOrLink(supabase, evt.data.id);
        break;
      case 'user.updated':
        await update(supabase, evt.data.id);
        break;
      case 'user.deleted': {
        if (!evt.data.id) break;
        invalidateClerkUser(evt.data.id);
        const user = await findByClerkId(supabase, evt.data.id);
        if (user) await deleteUserAccount(user.id, { identityAlreadyDeleted: true });
        break;
      }
    }
  } catch (error) {
    console.error('[CLERK WEBHOOK] Falha:', { type: evt.type, reason: error instanceof Error ? error.message : 'unknown' });
    logOperation('clerk.webhook', 'failed', { event_type: evt.type }, undefined, error);
    return new Response('Webhook handler failed', { status: 500 });
  }

  logOperation('clerk.webhook', 'ok', { event_type: evt.type });
  return ok();
}

export const POST = withRoute({ auth: 'public' }, handlePOST);
