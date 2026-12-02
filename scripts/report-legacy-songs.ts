/**
 * READ-ONLY report of songs whose stored text needs human review (legacy #mic#
 * marker, ambiguous layouts and other parser warnings). It only issues SELECTs.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node --import tsx scripts/report-legacy-songs.ts [output-prefix]
 *
 * Writes <prefix>.json and <prefix>.csv (default prefix: legacy-songs-report).
 */
import { writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { parseSong } from '../src/lib/music/index';

const PAGE_SIZE = 500;
const LEGACY_MARKER = /#mic#/i;

function csvCell(value: unknown): string {
  let text = String(value ?? '');
  // Spreadsheets treat these prefixes as formulas.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

async function main() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const report: Array<Record<string, unknown>> = [];
  let scanned = 0;
  let lastId = '';
  for (;;) {
    // Keyset pagination: unaffected by the server's row cap or by concurrent inserts.
    let query = db
      .from('SongVersion')
      .select('id, songId, versionNumber, sourceText, Song!SongVersion_songId_fkey (title, slug, currentVersionId)')
      .order('id', { ascending: true })
      .limit(PAGE_SIZE);
    if (lastId) query = query.gt('id', lastId);
    const { data, error } = await query;
    if (error) throw new Error(`Read failed: ${error.message}`);
    if (!data?.length) break;

    for (const version of data as any[]) {
      scanned += 1;
      const source: string = version.sourceText || '';
      if (!source) continue;
      const legacyMarker = LEGACY_MARKER.test(source);
      const { warnings } = parseSong(source);
      if (!legacyMarker && warnings.length === 0) continue;
      const song = Array.isArray(version.Song) ? version.Song[0] : version.Song;
      report.push({
        songId: version.songId,
        versionId: version.id,
        versionNumber: version.versionNumber,
        isCurrent: song?.currentVersionId === version.id,
        title: song?.title ?? null,
        slug: song?.slug ?? null,
        legacyMarker,
        warnings,
      });
    }
    lastId = data[data.length - 1].id;
  }

  const prefix = process.argv[2] || 'legacy-songs-report';
  writeFileSync(`${prefix}.json`, JSON.stringify({ scanned, flagged: report.length, songs: report }, null, 2));
  const header = ['songId', 'versionId', 'versionNumber', 'isCurrent', 'title', 'slug', 'legacyMarker', 'line', 'code', 'message'];
  const rows = report.flatMap((entry) => {
    const warnings = (entry.warnings as Array<{ line: number; code: string; message: string }>);
    const base = header.slice(0, 7).map((column) => entry[column]);
    return (warnings.length ? warnings : [{ line: '', code: 'legacy-marker', message: '' }])
      .map((warning) => [...base, warning.line, warning.code, warning.message].map(csvCell).join(','));
  });
  writeFileSync(`${prefix}.csv`, [header.join(','), ...rows].join('\n') + '\n');
  console.log(`Scanned ${scanned} versions; ${report.length} need review. Wrote ${prefix}.json and ${prefix}.csv.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
