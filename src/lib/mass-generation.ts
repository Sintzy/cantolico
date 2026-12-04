/** Turns the suggestions of a celebration into a mass: the recommended song of each moment. */
import type { CalendarCelebration } from '@/lib/liturgical-suggestions';
import type { LiturgicalMoment } from '@/types/mass';

/** Suggestions name a few moments differently from a Mass. */
const MASS_MOMENTS: Record<string, LiturgicalMoment> = {
  ENTRADA: 'ENTRADA',
  ATO_PENITENCIAL: 'ATO_PENITENCIAL',
  GLORIA: 'GLORIA',
  SALMO: 'SALMO_RESPONSORIAL',
  ACLAMACAO_EVANGELHO: 'ACLAMACAO_EVANGELHO',
  OFERENDAS: 'OFERENDAS',
  SANTO: 'SANTO',
  CORDEIRO_DEUS: 'CORDEIRO_DEUS',
  COMUNHAO: 'COMUNHAO',
  ACAO_DE_GRACAS: 'ACAO_GRACAS',
  FINAL: 'FINAL',
};

export function massFromSuggestions(
  celebration: CalendarCelebration,
  suggestions: Array<{ key: string; songs: Array<{ id: string }> }>,
) {
  const name = (celebration.summary?.name || celebration.title).slice(0, 200);
  // The first song of each moment is the recommended one.
  const items = suggestions.flatMap(({ key, songs }) => {
    const moment = MASS_MOMENTS[key];
    return moment && songs.length ? [{ moment, songId: songs[0].id }] : [];
  });
  // A Mass without a Gloria does not show an empty place for one.
  const hiddenMoments: LiturgicalMoment[] = suggestions.some(({ key }) => key === 'GLORIA') ? [] : ['GLORIA'];

  return {
    fields: {
      name,
      description: 'Gerada a partir das sugestões de cânticos do Cantólico.',
      date: `${celebration.date}T10:00:00`,
      celebration: name,
      liturgicalColor: celebration.color,
    },
    hiddenMoments,
    items,
  };
}
