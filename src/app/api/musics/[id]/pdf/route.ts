import { NextRequest, NextResponse } from 'next/server';
import { PDFDocument, rgb } from 'pdf-lib';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { detectKey, transposeSource } from '@/lib/music';
import { blocksHeight, flowBlocks, layoutSong, loadSongFonts, pdfSafe, type Frame } from '@/lib/music/pdf';
import { parseMomentsFromPostgreSQL } from '@/lib/utils';
import { getLiturgicalMomentLabel } from '@/lib/constants';
import { getClerkSession } from '@/lib/api-middleware';
import { premiumRequiredResponse, userCanUseFeature } from '@/lib/premium';
import { isLikelySongId, normalizeSongIdentifier } from '@/lib/song-identifier';
import * as fs from 'fs';
import * as path from 'path';

export const dynamic = 'force-dynamic';

const MOMENT_LABEL_OVERRIDES: Record<string, string> = {
  ACAO_GRACAS: 'Ação de Graças',
  ACAO_DE_GRACAS: 'Ação de Graças',
};

const getMomentDisplayName = (momentKey: string): string => {
  const normalizedMomentKey = momentKey.trim();
  const label = MOMENT_LABEL_OVERRIDES[normalizedMomentKey] || getLiturgicalMomentLabel(normalizedMomentKey);

  if (label !== normalizedMomentKey) {
    return label;
  }

  return normalizedMomentKey
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

async function findSongByIdOrSlug(id: string) {
  const songIdOrSlug = normalizeSongIdentifier(id);
  const looksLikeId = isLikelySongId(songIdOrSlug);
  let idLookupError: any = null;

  if (looksLikeId) {
    const { data, error } = await supabase
      .from('Song')
      .select('id, title, author, tags, moments, mainInstrument, currentVersionId')
      .eq('id', songIdOrSlug)
      .limit(1);

    if (error) {
      idLookupError = error;
    } else if (data?.[0]) {
      return { song: data[0], error: null };
    }
  }

  const { data, error } = await supabase
    .from('Song')
    .select('id, title, author, tags, moments, mainInstrument, currentVersionId')
    .eq('slug', songIdOrSlug)
    .limit(1);

  if (error) {
    return { song: null, error };
  }

  if (!data?.[0] && idLookupError) {
    return { song: null, error: idLookupError };
  }

  return { song: data?.[0] ?? null, error: null };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    // Clamp to one octave either way; non-numeric input means no transposition.
    const parsedTransposition = Number.parseInt(searchParams.get('transposition') || '0', 10);
    const transposition = Number.isFinite(parsedTransposition)
      ? Math.max(-11, Math.min(11, parsedTransposition))
      : 0;
    const showChords = searchParams.get('showChords') !== 'false';
    const fontSizeParam = searchParams.get('fontSize') || 'medium';
    const baseFontSize = fontSizeParam === 'small' ? 10 : fontSizeParam === 'large' ? 13 : 11;
    const forceBranding = searchParams.get('branding') === '1' || searchParams.get('logo') === '1';
    const withoutBranding = searchParams.get('branding') === '0' || searchParams.get('logo') === '0';
    const session = await getClerkSession();
    const canRemoveBranding = session
      ? await userCanUseFeature(session.user.id, 'export_pdf_without_logo')
      : false;

    if (withoutBranding && !canRemoveBranding) {
      return premiumRequiredResponse(
        'export_pdf_without_logo',
        'Exportar PDFs sem marca Cantólico faz parte do Premium.'
      );
    }

    const showBranding = canRemoveBranding ? forceBranding : true;

    const { song, error: songError } = await findSongByIdOrSlug(id);

    if (songError) {
      console.error('Error loading song for PDF:', { message: songError.message });
      return NextResponse.json({ error: 'Erro ao carregar música' }, { status: 500 });
    }

    if (!song) {
      return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    }

    const { data: versionData, error: versionError } = await supabase
      .from('SongVersion')
      .select('sourceText, sourceType')
      .eq('id', song.currentVersionId)
      .limit(1);

    if (versionError || !versionData || versionData.length === 0) {
      return NextResponse.json({ error: 'Versão da música não encontrada' }, { status: 404 });
    }

    const version = versionData[0];

    const pdfDoc = await PDFDocument.create();
    const fonts = await loadSongFonts(pdfDoc);
    const { regular: font, bold: boldFont } = fonts;
    const PAGE: [number, number] = [595.28, 841.89];
    const page = pdfDoc.addPage(PAGE);
    const [width, height] = PAGE;
    let y = height - 40;

    const centred = (text: string, size: number, face: typeof font, color: ReturnType<typeof rgb>) => {
      const safe = pdfSafe(text, face);
      const fitted = Math.min(size, (size * (width - 80)) / Math.max(1, face.widthOfTextAtSize(safe, size)));
      page.drawText(safe, { x: (width - face.widthOfTextAtSize(safe, fitted)) / 2, y, size: fitted, font: face, color });
    };

    if (showBranding) {
      try {
        const logo = await pdfDoc.embedPng(fs.readFileSync(path.join(process.cwd(), 'public', 'cantolicoemail.png')));
        page.drawImage(logo, { x: width / 2 - 15, y: y - 30, width: 30, height: 30 });
        y -= 45;
      } catch {
        centred('Cantólico', 12, boldFont, rgb(0.2, 0.4, 0.8));
        y -= 25;
      }
    }

    y -= 10;
    centred(song.title, 22, boldFont, rgb(0.1, 0.1, 0.1));
    y -= 28;

    if (song.author) {
      page.drawText(pdfSafe(`por ${song.author}`, font), { x: 50, y, size: 11, font, color: rgb(0.45, 0.45, 0.45) });
      y -= 20;
    }

    const source = version.sourceText || '';
    const currentKey = detectKey(transposeSource(source, transposition));
    const moments = parseMomentsFromPostgreSQL(song.moments) ?? [];
    if (moments.length || currentKey) {
      if (moments.length) {
        page.drawText(pdfSafe(moments.map((m: string) => getMomentDisplayName(m)).join(' • '), font), {
          x: 50, y, size: 10, font, color: rgb(0.45, 0.45, 0.45), maxWidth: width - 180,
        });
      }
      if (currentKey && showChords) {
        const keyText = `Tom: ${currentKey}`;
        page.drawText(keyText, { x: width - 50 - boldFont.widthOfTextAtSize(keyText, 10), y, size: 10, font: boldFont, color: rgb(0.2, 0.5, 0.8) });
      }
      y -= 16;
    }
    y -= 14;

    // One column when the song fits on the page, otherwise two columns over as many pages as needed.
    const margin = 50;
    const bottom = 60;
    const layout = (columnWidth: number) => layoutSong(source, { fonts, width: columnWidth, fontSize: baseFontSize, showChords, transpose: transposition });
    const fullWidth = width - margin * 2;
    const single = layout(fullWidth);
    const columns = blocksHeight(single) <= y - bottom ? 1 : 2;
    const gutter = 30;
    const columnWidth = columns === 1 ? fullWidth : (fullWidth - gutter) / 2;

    let frame: Frame = { page, x: margin, top: y, bottom };
    let column = 0;
    flowBlocks(columns === 1 ? single : layout(columnWidth), frame, () => {
      column = (column + 1) % columns;
      frame = column > 0
        ? { ...frame, x: margin + column * (columnWidth + gutter) }
        : { page: pdfDoc.addPage(PAGE), x: margin, top: height - margin, bottom };
      return frame;
    });

    if (showBranding) {
      for (const each of pdfDoc.getPages()) {
        each.drawText('cantolico.pt', { x: width / 2 - 30, y: 30, size: 9, font, color: rgb(0.55, 0.55, 0.55) });
      }
    }

    const pdfBytes = await pdfDoc.save();
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${encodeURIComponent(song.title)} - Cantolico.pdf"`,
      },
    });
  } catch (error) {
    console.error('Erro ao gerar PDF:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
