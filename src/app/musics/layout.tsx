import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Músicas",
  description: "Explora cânticos católicos com letras e acordes organizados por momentos litúrgicos.",
  path: "/musics",
  type: "website",
});

// Applies to every /musics route: the list depends on the query string, song pages
// carry short-lived signed file URLs and submission requires a session.
export const dynamic = 'force-dynamic';

export default function MusicsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
