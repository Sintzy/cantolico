import type { Metadata } from 'next';
import { getFollowedMass, getLiveByToken, LiveUnavailableError } from '@/lib/data/mass-live';
import { buildMetadata } from '@/lib/seo';
import FollowClient from './page.client';

interface PageProps {
  params: Promise<{ token: string }>;
}

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildMetadata({
  title: 'Acompanhar a celebração',
  description: 'A letra do cântico que se está a cantar.',
  path: '/seguir',
  index: false,
});

async function load(token: string) {
  try {
    const live = await getLiveByToken(token);
    const mass = live && (await getFollowedMass(live.massId));
    return mass ? { ...mass, itemId: live.itemId } : null;
  } catch (error) {
    if (error instanceof LiveUnavailableError) return null;
    throw error;
  }
}

export default async function FollowPage({ params }: PageProps) {
  const { token } = await params;
  const followed = await load(token);

  if (!followed) {
    return (
      <main className="mx-auto min-h-[60vh] max-w-xl px-5 py-20 text-center">
        <h1 className="font-display text-3xl text-stone-900">Esta celebração terminou</h1>
        <p className="mt-3 text-stone-500">O acompanhamento está desligado. Se a celebração está a decorrer, lê de novo o código QR.</p>
      </main>
    );
  }

  return <FollowClient token={token} name={followed.name} songs={followed.songs} initialItemId={followed.itemId} />;
}
