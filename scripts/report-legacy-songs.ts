/**
 * READ-ONLY report of songs whose stored text needs human review (legacy #mic#
 * marker, ambiguous layouts and other parser warnings). It only issues SELECTs.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node --import tsx scripts/report-legacy-songs.ts [output-prefix]
 *
 * Writes <prefix>.json, <prefix>.csv and <prefix>-preview.html (default prefix:
 * legacy-songs-report). The preview shows, side by side, how each flagged current
 * song renders now and how it would render with the proposed rewrite.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { applyLegacyFixes, escapeHtml, parseSong, proposeLegacyFixes, renderSongHtml } from '../src/lib/music/index';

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
  const previews: string[] = [];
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
      const fixes = proposeLegacyFixes(source);
      const proposal = { source: applyLegacyFixes(source, fixes), lines: fixes.map((fix) => fix.line) };
      if (proposal.lines.length && song?.currentVersionId === version.id) {
        const left = parseSong(proposal.source).warnings.filter((w) => w.code !== 'legacy-marker').length;
        previews.push(`<section><h2>${escapeHtml(song.title ?? version.songId)}</h2>
<p>${proposal.lines.length} linhas alteradas; ${left} avisos por rever. /musics/${escapeHtml(song.slug ?? '')}</p>
<div class="pair"><article><h3>Agora</h3>${renderSongHtml(source)}</article><article><h3>Proposta</h3>${renderSongHtml(proposal.source)}</article></div></section>`);
      }
      report.push({
        songId: version.songId,
        versionId: version.id,
        versionNumber: version.versionNumber,
        isCurrent: song?.currentVersionId === version.id,
        title: song?.title ?? null,
        slug: song?.slug ?? null,
        legacyMarker,
        warnings,
        proposedSource: proposal.lines.length ? proposal.source : null,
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
  const css = readFileSync(new URL('../src/styles/song-sheet.css', import.meta.url), 'utf8');
  writeFileSync(`${prefix}-preview.html`, `<!doctype html><html lang="pt-PT"><meta charset="utf-8"><title>Pré-visualização de cânticos antigos</title>
<style>${css}
body{font-family:system-ui,sans-serif;margin:2rem}.pair{display:grid;grid-template-columns:1fr 1fr;gap:2rem}article{border:1px solid #ddd;border-radius:8px;padding:1rem;overflow:auto}section{margin-bottom:3rem}</style>
<h1>${previews.length} cânticos com proposta</h1>
${previews.join('\n')}`);
  console.log(`Scanned ${scanned} versions; ${report.length} need review; ${previews.length} have a proposed rewrite. Wrote ${prefix}.json, ${prefix}.csv and ${prefix}-preview.html. Nothing was changed in the database.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
