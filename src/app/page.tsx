import BannerDisplay from '@/components/BannerDisplay';
import HomePageClient, { type NewsItem } from './HomePageClient';
import { adminSupabase } from '@/lib/supabase-admin';
import { buildMetadata, buildOrganizationJsonLd, buildWebsiteJsonLd, serializeJsonLd } from '@/lib/seo';

export const metadata = buildMetadata({
  title: 'Cantólico | Biblioteca de Cânticos Católicos',
  description: 'Plataforma gratuita para descobrir, organizar e partilhar cânticos católicos da lingua portuguesa.',
  path: '/',
  type: 'website',
});

// Only public data is rendered here.
export const revalidate = 600;

/** `null` means the lookup failed, so the browser tries again and can report it. */
async function getLatestNews(): Promise<NewsItem[] | null> {
  try {
    const { data, error } = await adminSupabase
      .from('News')
      .select('id,title,slug,summary,coverImageUrl,publishedAt')
      .eq('isPublished', true)
      .order('publishedAt', { ascending: false })
      .limit(3);
    if (error) throw new Error(error.message);
    return data ?? [];
  } catch (error) {
    console.error('[HOME] Failed to load news', error);
    return null;
  }
}

export default async function HomePage() {
  const news = await getLatestNews();
  const websiteStructuredData = buildWebsiteJsonLd();
  const organizationStructuredData = buildOrganizationJsonLd();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteStructuredData) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationStructuredData) }}
      />
      <BannerDisplay page="HOME" />
      <div className="min-h-screen">
        <HomePageClient initialNews={news} />
      </div>
    </>
  );
}