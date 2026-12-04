/** The liturgical season of a date (Roman rite, as kept in Portugal). */
export type LiturgicalSeason = 'ADVENTO' | 'NATAL' | 'QUARESMA' | 'PASCOA' | 'COMUM';

export const SEASON_LABELS: Record<LiturgicalSeason, string> = {
  ADVENTO: 'Advento', NATAL: 'Natal', QUARESMA: 'Quaresma', PASCOA: 'Páscoa', COMUM: 'Tempo Comum',
};

const DAY = 86_400_000;
const utc = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

/** Gregorian Easter Sunday (Meeus/Jones/Butcher). */
export function easterSunday(year: number): number {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return utc(year, month, ((h + l - 7 * m + 114) % 31) + 1);
}

const sundayOnOrAfter = (time: number) => time + ((7 - new Date(time).getUTCDay()) % 7) * DAY;

export function liturgicalSeason(isoDate: string): LiturgicalSeason {
  const [year, month, day] = isoDate.split('-').map(Number);
  const time = utc(year, month, day);
  const easter = easterSunday(year);
  // Christmas lasts until the Baptism of the Lord, the Sunday after Epiphany.
  if (time <= sundayOnOrAfter(utc(year, 1, 7)) || time >= utc(year, 12, 25)) return 'NATAL';
  if (time >= sundayOnOrAfter(utc(year, 11, 27))) return 'ADVENTO';
  if (time >= easter - 46 * DAY && time < easter) return 'QUARESMA';
  if (time >= easter && time <= easter + 49 * DAY) return 'PASCOA';
  return 'COMUM';
}
