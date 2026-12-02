import { Metadata } from "next";
import { getPlaylistAccess } from "@/lib/data/playlists";
import { adminSupabase } from '@/lib/supabase-admin';
import { buildMetadata } from "@/lib/seo";

interface PlaylistLayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  
  try {
    // Without a viewer, only what an anonymous visitor may see is described.
    const access = await getPlaylistAccess(id, null);
    if (!access || !access.canView) {
      return buildMetadata({
        title: "Playlist",
        description: "Informações da playlist indisponíveis.",
        path: `/playlists/${id}`,
        index: false,
      });
    }
    const { playlist } = access;

    const isPublicPlaylist = access.visibility === 'PUBLIC';

    // Get song count separately
    const { count: songCount } = await adminSupabase
      .from('PlaylistItem')
      .select('*', { count: 'exact', head: true })
      .eq('playlistId', id);

    return buildMetadata({
      title: `${playlist.name} | Playlist`,
      description: playlist.description || `Playlist ${playlist.name} com ${songCount || "várias"} músicas selecionadas.`,
      path: `/playlists/${id}`,
      type: "article",
      index: isPublicPlaylist,
    });
  } catch (error) {
    // If an error occurs while fetching metadata (permissions, RLS, network),
    // avoid returning a not-found, but surface a neutral metadata object so the
    // client can decide how to render. Log the error for diagnostics.
    console.warn('generateMetadata: error fetching playlist metadata', error);
    return buildMetadata({
      title: "Playlist",
      description: "Informações da playlist indisponíveis no momento.",
      path: `/playlists/${await params.then(p => p.id)}`,
      index: false,
    });
  }
}

export default function PlaylistLayout({ children }: PlaylistLayoutProps) {
  return children;
}
