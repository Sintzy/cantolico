import { Suspense } from 'react';
import { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { adminSupabase } from '@/lib/supabase-admin';
import { buildMetadata } from '@/lib/seo';
import { parseMomentsFromPostgreSQL, parseTagsFromPostgreSQL } from '@/lib/utils';
import MusicsPageClient from './page.client';
import BannerDisplay from '@/components/BannerDisplay';
import { RouteLoading } from '@/components/RouteLoading';

export const metadata: Metadata = buildMetadata({
  title: 'Cânticos Católicos - Biblioteca Completa',
  description: 'Descobre centenas de cânticos católicos organizados por momentos litúrgicos, instrumentos e tags.',
  path: '/musics',
});

// Must not exceed PostgREST's max_rows (1000 by default).
const CATALOGUE_PAGE = 1000;

/**
 * The page renders per request (the filters live in the query string), but the
 * public catalogue is shared between visitors for a few minutes. Nothing about
 * the viewer may be added here. A failed lookup throws, so it is never cached.
 */
const getCatalogue = unstable_cache(
  async () => {
    // Read in ranges: a single select is silently cut off at the server's row cap.
    const rows: any[] = [];
    for (let from = 0; ; from += CATALOGUE_PAGE) {
      const { data, error } = await adminSupabase
        .from('Song')
        .select('id, title, slug, moments, tags, mainInstrument, createdAt, Star(count)')
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + CATALOGUE_PAGE - 1);

      if (error) {
        throw new Error(`Song catalogue lookup failed: ${error.message}`);
      }
      rows.push(...(data ?? []));
      if ((data?.length ?? 0) < CATALOGUE_PAGE) break;
    }

    return rows.map(song => ({
      id: song.id as string,
      title: song.title as string,
      slug: song.slug as string,
      mainInstrument: song.mainInstrument as string,
      createdAt: song.createdAt as string,
      starCount: (song.Star?.[0]?.count ?? 0) as number,
      moments: parseMomentsFromPostgreSQL(song.moments),
      tags: parseTagsFromPostgreSQL(song.tags),
    }));
  },
  ['musics-catalogue'],
  { revalidate: 300, tags: ['songs'] },
);

async function Catalogue() {
  return <MusicsPageClient songs={await getCatalogue()} />;
}

export default function MusicsPage() {
  return (
    <>
      <BannerDisplay page="MUSICS" />
      {/* Not a loading.tsx: that would also wrap song pages and turn their 404s and redirects into 200s. */}
      <Suspense fallback={<RouteLoading label="A carregar os cânticos…" />}>
        <Catalogue />
      </Suspense>
    </>
  );
}
