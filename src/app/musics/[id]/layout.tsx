import { Metadata } from "next";
import { getPublicSong } from "@/lib/data/songs";
import { toLyricsText } from "@/lib/music";
import { buildMetadata, serializeJsonLd } from "@/lib/seo";
import { songDescription, songStructuredData } from "@/lib/seo/song";
import { buildBreadcrumbJsonLd } from "@/lib/seo/structured";
import type { PublicSong } from "@/lib/data/songs";
import { getLiturgicalMomentLabel } from "@/lib/constants";

interface MusicLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

/** Missing songs and lookup failures both fall back to generic metadata. */
const getSongForLayout = (id: string) => getPublicSong(id).catch(() => null);

const seoSong = (song: PublicSong) => ({
  title: song.title,
  slug: song.slug,
  author: song.author,
  createdAt: song.createdAt,
  moments: song.moments.map(getLiturgicalMomentLabel),
  tags: song.tags,
  lyrics: toLyricsText(song.currentVersion?.sourceText ?? ""),
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const song = await getSongForLayout(id);

  if (!song?.slug) {
    return buildMetadata({
      title: "Música não encontrada",
      description: "Esta música não existe no nosso cancioneiro.",
      path: `/musics/${id}`,
      index: false,
    });
  }

  return buildMetadata({
    title: `${song.title} — Letra e Acordes`,
    description: songDescription(seoSong(song)),
    path: `/musics/${song.slug}`,
    type: "article",
  });
}

export default async function MusicLayout({ children, params }: MusicLayoutProps) {
  const { id } = await params;
  const song = await getSongForLayout(id);

  const jsonLd = song?.slug
    ? serializeJsonLd([
        songStructuredData(seoSong(song)),
        buildBreadcrumbJsonLd([
          { name: "Início", path: "/" },
          { name: "Cânticos", path: "/musics" },
          { name: song.title, path: `/musics/${song.slug}` },
        ]),
      ])
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      )}
      {children}
    </>
  );
}
