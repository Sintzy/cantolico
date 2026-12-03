import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { buildMetadata } from '@/lib/seo';
import MassPageClient from './page.client';
import { canEditMass, findMembershipByEmail } from '@/lib/mass-collaboration';

interface PageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  
  const { data: mass } = await supabase
    .from('Mass')
    .select('name, description, celebration, visibility')
    .eq('id', id)
    .single();

  // Names of private Masses are not described to whoever holds the link.
  if (!mass || mass.visibility === 'PRIVATE') {
    return buildMetadata({
      title: 'Missa não encontrada',
      description: 'Esta missa não existe no Cantólico.',
      path: `/missas/${id}`,
      index: false,
    });
  }

  const description = mass.description
    || (mass.celebration ? `Cânticos para ${mass.celebration}` : null)
    || 'Organização de cânticos para celebração litúrgica';

  return buildMetadata({
    title: mass.name,
    description,
    path: `/missas/${id}`,
    type: 'article',
    index: mass.visibility === 'PUBLIC',
  });
}

async function getMass(id: string, userId?: number, userEmail?: string, userRole?: string) {
  const { data: mass, error } = await supabase
    .from('Mass')
    .select(`
      id,
      name,
      description,
      date,
      parish,
      celebrant,
      celebration,
      liturgicalColor,
      visibility,
      hiddenMoments,
      userId,
      createdAt,
      updatedAt,
      User!Mass_userId_fkey (
        id,
        name,
        image
      ),
      MassItem (
        id,
        songId,
        moment,
        order,
        note,
        transpose,
        addedById,
        createdAt,
        Song!MassItem_songId_fkey (
          id,
          title,
          slug,
          tags,
          author,
          capo,
          SongVersion!Song_currentVersionId_fkey (
            sourceText,
            keyOriginal,
            youtubeLink,
            spotifyLink
          )
        )
      ),
      MassMember (
        id,
        userEmail,
        role,
        status,
        invitedBy,
        invitedAt,
        acceptedAt
      )
    `)
    .eq('id', id)
    .single();

  if (error || !mass) {
    return null;
  }

  // Check access
  const isOwner = userId === mass.userId;
  const isAdmin = userRole === 'ADMIN';
  
  if (mass.visibility === 'PRIVATE' && !isOwner && !isAdmin) {
    const isMember = findMembershipByEmail(mass.MassMember, userEmail)?.status === 'ACCEPTED';
    if (!isMember) {
      return null;
    }
  }

  // Sort items by moment order and item order
  const momentOrder: Record<string, number> = {
    ENTRADA: 1, ATO_PENITENCIAL: 2, GLORIA: 3, SALMO_RESPONSORIAL: 4,
    ACLAMACAO_EVANGELHO: 5, OFERENDAS: 6, SANTO: 7, PAI_NOSSO: 8,
    SAUDACAO_PAZ: 9, CORDEIRO_DEUS: 10, COMUNHAO: 11, ACAO_GRACAS: 12,
    FINAL: 13, OUTRO: 99
  };

  const sortedItems = (mass.MassItem || [])
    .sort((a: any, b: any) => {
      const orderA = momentOrder[a.moment] || 99;
      const orderB = momentOrder[b.moment] || 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.order - b.order;
    })
    .map((item: any) => ({
      ...item,
      Song: undefined,
      song: item.Song ? {
        ...item.Song,
        currentVersion: (Array.isArray(item.Song.SongVersion) ? item.Song.SongVersion[0] : item.Song.SongVersion) || null
      } : null
    }));

  const membership = findMembershipByEmail(mass.MassMember, userEmail);

  // Collaborator addresses are only for the owner, admins and accepted members.
  const canSeeMembers = isOwner || isAdmin || membership?.status === 'ACCEPTED';
  const members = canSeeMembers ? mass.MassMember || [] : [];

  return {
    ...mass,
    MassMember: undefined,
    user: (Array.isArray(mass.User) ? mass.User[0] : mass.User) || null,
    items: sortedItems,
    members,
    _count: {
      items: sortedItems.length,
      members: members.length
    },
    isOwner,
    canEdit: canEditMass(mass.userId, userId, userRole, membership),
  };
}

export default async function MassPage({ params }: PageProps) {
  const { id } = await params;
  const user = await getAuthenticatedUser();

  const mass = await getMass(id, user?.supabaseUserId, user?.email, user?.role);

  if (!mass) {
    notFound();
  }

  return <MassPageClient initialMass={mass as any} />;
}
