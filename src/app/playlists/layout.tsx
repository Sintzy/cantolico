import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Playlists",
  description: "Explora playlists católicas organizadas por momentos litúrgicos e celebrações.",
  path: "/playlists",
  type: "website",
});

// Playlists depend on the viewer's session and on visibility that can change at any time.
export const dynamic = 'force-dynamic';

export default function PlaylistsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
