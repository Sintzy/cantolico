/**
 * The page furniture every PDF of Cantólico shares: title block, song titles,
 * notes and footer, in the site's fonts and colours.
 */
import type { PDFDocument, PDFFont, PDFImage, PDFPage } from 'pdf-lib';

import { PDF_COLORS, pdfSafe, readPublicAsset, type SongFonts } from './pdf';

export const A4: [number, number] = [595.28, 841.89];
export const PAGE_MARGIN = 50;
/** Leaves room for the footer. */
export const PAGE_BOTTOM = 64;

/** Breaks text into lines no wider than `width`. Words longer than a line stay whole. */
export function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = current ? `${current} ${word}` : word;
      if (current && font.widthOfTextAtSize(next, size) > width) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    lines.push(current);
  }
  return lines;
}

/** Shrinks a single line until it fits, down to 60% of its size. */
function fitted(text: string, font: PDFFont, size: number, width: number) {
  const natural = font.widthOfTextAtSize(text, size);
  return natural <= width ? size : Math.max(size * 0.6, (size * width) / natural);
}

export interface Heading {
  /** Small capitals above the title: the moment, the celebration… */
  kicker?: string;
  title: string;
  /** A quieter line below: author, date, parish… */
  subtitle?: string;
  /** Right-aligned on the subtitle line, such as the key. */
  aside?: string;
}

/** The title block at the top of a document. Returns where the content starts. */
export function drawHeading(page: PDFPage, fonts: SongFonts, heading: Heading, top: number): number {
  const { width } = page.getSize();
  const inner = width - PAGE_MARGIN * 2;
  let y = top;
  if (heading.kicker) {
    const text = pdfSafe(heading.kicker.toUpperCase(), fonts.bold);
    y -= 9;
    page.drawText(text, { x: PAGE_MARGIN, y, size: fitted(text, fonts.bold, 8.5, inner), font: fonts.bold, color: PDF_COLORS.accent });
    y -= 10;
  }
  for (const line of wrapText(pdfSafe(heading.title, fonts.display), fonts.display, 28, inner).slice(0, 3)) {
    y -= 26;
    page.drawText(line, { x: PAGE_MARGIN, y, size: fitted(line, fonts.display, 28, inner), font: fonts.display, color: PDF_COLORS.ink });
    y -= 6;
  }
  if (heading.subtitle || heading.aside) {
    y -= 13;
    const aside = heading.aside ? pdfSafe(heading.aside, fonts.bold) : '';
    const asideWidth = aside ? fonts.bold.widthOfTextAtSize(aside, 10) : 0;
    if (heading.subtitle) {
      const text = pdfSafe(heading.subtitle, fonts.regular);
      const room = inner - asideWidth - (aside ? 16 : 0);
      page.drawText(text, { x: PAGE_MARGIN, y, size: fitted(text, fonts.regular, 10, room), font: fonts.regular, color: PDF_COLORS.muted });
    }
    if (aside) page.drawText(aside, { x: width - PAGE_MARGIN - asideWidth, y, size: 10, font: fonts.bold, color: PDF_COLORS.chord });
  }
  y -= 12;
  page.drawLine({ start: { x: PAGE_MARGIN, y }, end: { x: width - PAGE_MARGIN, y }, thickness: 0.75, color: PDF_COLORS.rule });
  return y - 18;
}

/** Height a song title takes with `songTitle`, to keep it with the first lines of the song. */
export const SONG_TITLE_HEIGHT = 44;

/** A song inside a longer document: its moment and title, as on the Mass page. */
export function drawSongTitle(page: PDFPage, fonts: SongFonts, x: number, top: number, width: number, song: { kicker?: string; title: string; aside?: string }): number {
  let y = top;
  if (song.kicker) {
    y -= 8;
    page.drawText(pdfSafe(song.kicker.toUpperCase(), fonts.bold), { x, y, size: 8, font: fonts.bold, color: PDF_COLORS.accent });
    y -= 6;
  }
  const aside = song.aside ? pdfSafe(song.aside, fonts.bold) : '';
  const asideWidth = aside ? fonts.bold.widthOfTextAtSize(aside, 9) : 0;
  const title = pdfSafe(song.title, fonts.display);
  y -= 17;
  page.drawText(title, { x, y, size: fitted(title, fonts.display, 18, width - asideWidth - 12), font: fonts.display, color: PDF_COLORS.ink });
  if (aside) page.drawText(aside, { x: x + width - asideWidth, y: y + 2, size: 9, font: fonts.bold, color: PDF_COLORS.chord });
  return y - 10;
}

/** A note left for the musicians. Returns the lines to draw, measured for `width`. */
export function noteLines(note: string, fonts: SongFonts, size: number, width: number): string[] {
  return wrapText(pdfSafe(`Nota: ${note}`, fonts.regular), fonts.regular, size, width);
}

export async function loadLogo(doc: PDFDocument): Promise<PDFImage | null> {
  const bytes = await readPublicAsset('cantolicoemail.png');
  try {
    return bytes ? await doc.embedPng(bytes) : null;
  } catch {
    return null;
  }
}

/** Footer on every page: the brand (unless removed with Premium) and the page number. */
export function drawFooters(doc: PDFDocument, fonts: SongFonts, branding: { logo: PDFImage | null } | null) {
  const pages = doc.getPages();
  pages.forEach((page, index) => {
    const { width } = page.getSize();
    const y = 30;
    page.drawLine({ start: { x: PAGE_MARGIN, y: y + 14 }, end: { x: width - PAGE_MARGIN, y: y + 14 }, thickness: 0.5, color: PDF_COLORS.rule });
    if (branding) {
      let x = PAGE_MARGIN;
      if (branding.logo) {
        page.drawImage(branding.logo, { x, y: y - 3, width: 11, height: 11 });
        x += 15;
      }
      page.drawText(pdfSafe('Cantólico · cantolico.pt', fonts.regular), { x, y, size: 8, font: fonts.regular, color: PDF_COLORS.muted });
    }
    if (pages.length > 1) {
      const number = `${index + 1} / ${pages.length}`;
      page.drawText(number, { x: width - PAGE_MARGIN - fonts.regular.widthOfTextAtSize(number, 8), y, size: 8, font: fonts.regular, color: PDF_COLORS.muted });
    }
  });
}
