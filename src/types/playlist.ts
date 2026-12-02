// Playlist types and interfaces
export interface PlaylistVisibility {
  type: 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED';
  isPublic: boolean;
  isPrivate: boolean;
  isNotListed: boolean;
}

export const getVisibilityFromPlaylist = (playlist: { isPublic: boolean | null }): 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED' => {
  if (playlist.isPublic === true) return 'PUBLIC';
  if (playlist.isPublic === null) return 'NOT_LISTED';
  return 'PRIVATE';
};

export const getVisibilityFlags = (visibility: 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED') => {
  return {
    isPublic: visibility === 'PUBLIC' ? true : false
  };
};

export function getVisibilityLabel(visibility: PlaylistVisibility | 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED'): string {
  const visibilityType = typeof visibility === 'string' ? visibility : visibility.type;
  
  switch (visibilityType) {
    case 'PUBLIC':
      return 'Pública';
    case 'PRIVATE':
      return 'Privada';
    case 'NOT_LISTED':
      return 'Não Listada';
    default:
      return 'Pública';
  }
}
