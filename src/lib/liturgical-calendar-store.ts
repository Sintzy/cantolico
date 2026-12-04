import { createHash } from 'node:crypto';
import { adminSupabase } from '@/lib/supabase-admin';
import {
  type CalendarCelebration,
  SNL_CALENDAR_URL,
  readSnlAgenda,
  summariseCelebration,
} from '@/lib/liturgical-suggestions';
import { fetchBible } from '@/lib/liturgical-readings';
import { indexSongs, suggestSongs, MOMENTS, type SongSuggestionUsage, type SuggestionReason } from '@/lib/liturgical-ranking';
import { chunk, fetchAllRows } from '@/lib/postgrest';
import { replaceDaySuggestions } from '@/lib/liturgical-replace';

const ALGORITHM_VERSION = 2;
/** Moments the table only accepts after `20261204000000_more_suggestion_moments.sql`. */
const NEWER_MOMENTS = ['GLORIA', 'SALMO', 'ACAO_DE_GRACAS'];
const CHECK_VIOLATION = '23514';
const HISTORY_DAYS = 120;
const FUTURE_DAYS = 400;

function localDate(offsetDays = 0) {
  const date = new Date();
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function sourceHash(celebration: CalendarCelebration) {
  return createHash('sha256')
    .update(JSON.stringify({
      title: celebration.title,
      description: celebration.description || '',
      categories: celebration.categories || [],
      color: celebration.color,
      summary: celebration.summary || {},
    }))
    .digest('hex');
}

/** The readings are read again from the description, so a better parser applies to stored days too. */
function readSummary(row: any) {
  const { suggestionReasons: _reasons, ...stored } = row.summary || {};
  const parsed = summariseCelebration(row.description || undefined);
  return {
    ...stored,
    ...parsed,
    readings: parsed.readings.length ? parsed.readings : stored.readings || [],
    alternatives: [...new Set<string>([...parsed.alternatives, ...(stored.alternatives || [])])],
  };
}

function toCelebration(row: any): CalendarCelebration {
  return {
    date: row.date,
    title: row.title,
    description: row.description || undefined,
    categories: row.categories || [],
    color: row.color || null,
    summary: readSummary(row),
  };
}

function consolidateCalendarDays(celebrations: CalendarCelebration[]) {
  const celebrationsByDate = new Map<string, CalendarCelebration[]>();
  celebrations.forEach(celebration => {
    const sameDay = celebrationsByDate.get(celebration.date) || [];
    sameDay.push(celebration);
    celebrationsByDate.set(celebration.date, sameDay);
  });

  return [...celebrationsByDate.values()].map(dayCelebrations => {
    const [primary, ...additional] = dayCelebrations;
    if (!additional.length) return primary;

    // SNL occasionally publishes two valid observances for the same civil day
    // (for example, a weekday and its evening celebration). LiturgicalCalendarDay
    // intentionally has one stable record per date, so retain the extra entries
    // as named alternatives instead of losing them or duplicating the upsert key.
    const alternatives = new Set(primary.summary?.alternatives || []);
    additional.forEach(celebration => {
      const detail = [celebration.title, celebration.description].filter(Boolean).join(' — ');
      alternatives.add(detail);
    });

    return {
      ...primary,
      categories: [...new Set(dayCelebrations.flatMap(celebration => celebration.categories || []))],
      color: primary.color || additional.find(celebration => celebration.color)?.color || null,
      summary: {
        readings: [],
        ...primary.summary,
        alternatives: [...alternatives],
      },
    };
  });
}

export async function getStoredLiturgicalSuggestions(date: string) {
  const { data: calendarDay, error: calendarError } = await adminSupabase
    .from('LiturgicalCalendarDay')
    .select('id,date,title,description,categories,color,summary,sourceUrl,sourceHash')
    .eq('date', date)
    .maybeSingle();
  if (calendarError) throw calendarError;
  if (!calendarDay) return null;

  const { data: storedSuggestions, error: suggestionsError } = await adminSupabase
    .from('LiturgicalSuggestion')
    .select('moment,songId,position')
    .eq('calendarDayId', calendarDay.id)
    .order('position', { ascending: true });
  if (suggestionsError) throw suggestionsError;

  const songIds = [...new Set((storedSuggestions || []).map((item: any) => item.songId))];
  const { data: songs, error: songsError } = songIds.length
    ? await adminSupabase.from('Song').select('id,title,slug,tags,moments').in('id', songIds)
    : { data: [], error: null };
  if (songsError) throw songsError;

  const songsById = new Map((songs || []).map((song: any) => [song.id, song]));
  const celebration = toCelebration(calendarDay);
  const reasons: Record<string, SuggestionReason> = (calendarDay.summary as any)?.suggestionReasons || {};
  const suggestions = MOMENTS
    .map(({ key, label, guidance }) => ({
      key,
      label,
      guidance,
      songs: (storedSuggestions || [])
        .filter((item: any) => item.moment === key)
        .sort((a: any, b: any) => a.position - b.position)
        .flatMap((item: any) => {
          const song = songsById.get(item.songId);
          return song ? [{ ...song, ...(reasons[`${key}:${song.id}`] ? { why: reasons[`${key}:${song.id}`] } : {}) }] : [];
        }),
    }))
    // The newer moments only appear on days that have songs for them.
    .filter(suggestion => suggestion.songs.length || !NEWER_MOMENTS.includes(suggestion.key));

  return {
    celebration,
    suggestions,
    source: { name: 'Agenda Litúrgica do SNL', url: calendarDay.sourceUrl },
    catalogAvailable: true,
    catalogSource: 'database' as const,
  };
}

async function fetchSnlAgenda() {
  // Cloudflare protects the SNL calendar from anonymous Undici requests. A
  // descriptive user agent keeps this scheduled import identifiable.
  const response = await fetch(SNL_CALENDAR_URL, {
    cache: 'no-store',
    headers: {
      Accept: 'text/calendar,text/plain;q=0.9,*/*;q=0.1',
      'User-Agent': 'Cantolico Liturgical Calendar Sync/1.0 (+https://cantolico.pt)',
    },
  });
  if (!response.ok) throw new Error(`SNL respondeu com ${response.status} ${response.statusText}`.trim());

  return response.text();
}

/** Stores the celebrations of an SNL agenda. */
async function importSnlAgenda(ics: string) {
  const celebrations = consolidateCalendarDays(readSnlAgenda(ics));

  // The reasons of days that are not regenerated must survive the new import.
  const stored = await fetchAllRows<any>((from, to) => adminSupabase
    .from('LiturgicalCalendarDay').select('date,summary').order('date', { ascending: true }).range(from, to));
  const reasons = new Map(stored.map(row => [row.date, row.summary?.suggestionReasons]));

  const rows = celebrations.map(celebration => ({
    date: celebration.date,
    title: celebration.title,
    description: celebration.description || null,
    categories: celebration.categories || [],
    color: celebration.color,
    summary: { ...(celebration.summary || { readings: [], alternatives: [] }), suggestionReasons: reasons.get(celebration.date) },
    sourceHash: sourceHash(celebration),
    sourceUrl: SNL_CALENDAR_URL,
    syncedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
  // Keyed once more at the database conflict key, so a changed feed cannot repeat a date.
  const calendarRows = [...new Map(rows.map(row => [row.date, row])).values()];
  const { error } = await adminSupabase.from('LiturgicalCalendarDay').upsert(calendarRows, { onConflict: 'date' });
  if (error) throw error;
  return calendarRows.length;
}

async function loadCatalogue() {
  const songs = await fetchAllRows<any>((from, to) => adminSupabase
    .from('Song')
    .select('id,title,slug,tags,moments,currentVersionId')
    .order('id', { ascending: true })
    .range(from, to));
  const lyrics = new Map<string, string>();
  for (const ids of chunk(songs.map(song => song.currentVersionId).filter(Boolean), 100)) {
    const { data, error } = await adminSupabase.from('SongVersion').select('id,lyricsPlain').in('id', ids);
    if (error) throw error;
    (data || []).forEach((version: any) => lyrics.set(version.id, version.lyricsPlain || ''));
  }
  return songs.map(song => ({ ...song, lyrics: lyrics.get(song.currentVersionId) || '' }));
}

/** `agenda` is an `agenda.ics` sent by an administrator; without it the SNL is asked for it. */
export async function syncLiturgicalCalendar(agenda?: string) {
  let calendarImported = 0;
  let warning: string | undefined;
  if (agenda !== undefined) {
    // A file that cannot be imported is the whole request failing.
    calendarImported = await importSnlAgenda(agenda);
  } else {
    // The stored calendar covers months ahead: when the SNL refuses the import, the
    // suggestions are still brought up to date and the failure is reported.
    try {
      calendarImported = await importSnlAgenda(await fetchSnlAgenda());
    } catch (error) {
      warning = error instanceof Error ? error.message : 'Não foi possível importar o calendário do SNL.';
      console.warn('[LITURGY_SYNC] calendar import failed; using the stored calendar', { message: (error as { message?: string })?.message });
    }
  }

  const from = localDate(-HISTORY_DAYS);
  const until = localDate(FUTURE_DAYS);
  const today = localDate();

  // Read in ranges: ~520 days and over 10 000 suggestions exceed the server's row cap.
  const calendarDays = await fetchAllRows<any>((rangeFrom, rangeTo) => adminSupabase
    .from('LiturgicalCalendarDay')
    .select('id,date,title,description,categories,color,summary,sourceUrl,sourceHash,syncedAt')
    .gte('date', from)
    .lte('date', until)
    .order('date', { ascending: true })
    .range(rangeFrom, rangeTo));
  if (!calendarDays.some((day: any) => day.date >= today)) {
    throw new Error(warning || 'Não há celebrações futuras no calendário guardado.');
  }

  const existing = await fetchAllRows<any>((rangeFrom, rangeTo) => adminSupabase
    .from('LiturgicalSuggestion')
    .select('id,calendarDayId,celebrationDate,moment,songId,position,score,calendarHash,algorithmVersion')
    .gte('celebrationDate', from)
    .lte('celebrationDate', until)
    .order('id', { ascending: true })
    .range(rangeFrom, rangeTo));

  const songs = await loadCatalogue();
  // An empty catalogue must never wipe published suggestions.
  if (!songs.length) throw new Error('O catálogo de cânticos veio vazio; sugestões mantidas.');
  const catalogueHash = sha256(JSON.stringify(songs.map(song => [song.id, song.currentVersionId, song.title, song.tags, song.moments])));
  const dayHash = (day: any) => sha256(`${day.sourceHash}:${catalogueHash}`);

  const existingByDay = new Map<string, any[]>();
  for (const suggestion of existing) {
    const entries = existingByDay.get(suggestion.calendarDayId) || [];
    entries.push(suggestion);
    existingByDay.set(suggestion.calendarDayId, entries);
  }
  // Past days keep what was suggested; today and later follow the calendar and the catalogue.
  const daysToGenerate = calendarDays.filter((day: any) => {
    const suggestions = existingByDay.get(day.id) || [];
    return !suggestions.length || (day.date >= today
      && suggestions.some(item => item.calendarHash !== dayHash(day) || item.algorithmVersion !== ALGORITHM_VERSION));
  });

  const result = { calendarDays: calendarImported, generatedDays: 0, generatedSuggestions: 0, ...(warning ? { warning } : {}) };
  if (!daysToGenerate.length) return result;

  const bible = await fetchBible();
  const index = indexSongs(songs);

  // In chronological order, so each day rotates against the choices before it.
  const usageHistory: SongSuggestionUsage[] = [];
  const rowsToInsert: any[] = [];
  const reasonsByDay = new Map<string, Record<string, SuggestionReason>>();
  const daysToReplace = new Set<string>(daysToGenerate.map((day: any) => day.id));

  for (const day of calendarDays) {
    if (!daysToReplace.has(day.id)) {
      (existingByDay.get(day.id) || []).forEach(item => usageHistory.push({ songId: item.songId, moment: item.moment, celebrationDate: item.celebrationDate }));
      continue;
    }

    const reasons: Record<string, SuggestionReason> = {};
    for (const suggestion of suggestSongs(toCelebration(day), index, { history: usageHistory.slice(-3000), bible })) {
      suggestion.songs.forEach((song, position) => {
        rowsToInsert.push({
          calendarDayId: day.id,
          celebrationDate: day.date,
          moment: suggestion.key,
          songId: song.id,
          position: position + 1,
          score: Number(song.score.toFixed(3)),
          calendarHash: dayHash(day),
          algorithmVersion: ALGORITHM_VERSION,
        });
        if (song.why) reasons[`${suggestion.key}:${song.id}`] = song.why;
        usageHistory.push({ songId: song.id, moment: suggestion.key, celebrationDate: day.date });
      });
    }
    reasonsByDay.set(day.id, reasons);
  }

  let rows = rowsToInsert;
  try {
    await replaceDaySuggestions([...daysToReplace], rows, existingByDay);
  } catch (error) {
    if ((error as { code?: string }).code !== CHECK_VIOLATION) throw error;
    // The migration for the newer moments is not applied yet: store the original eight,
    // marked as incomplete so the first sync after the migration regenerates them.
    rows = rowsToInsert
      .filter(row => !NEWER_MOMENTS.includes(row.moment))
      .map(row => ({ ...row, calendarHash: `${row.calendarHash}:incomplete` }));
    await replaceDaySuggestions([...daysToReplace], rows, existingByDay);
  }

  for (const days of chunk(calendarDays.filter((day: any) => reasonsByDay.has(day.id)), 100)) {
    const { error } = await adminSupabase.from('LiturgicalCalendarDay').upsert(
      days.map((day: any) => ({ ...day, summary: { ...day.summary, suggestionReasons: reasonsByDay.get(day.id) }, updatedAt: new Date().toISOString() })),
      { onConflict: 'date' },
    );
    if (error) throw error;
  }

  return { ...result, generatedDays: daysToGenerate.length, generatedSuggestions: rows.length };
}
