import { NextRequest, NextResponse } from 'next/server';
import { PDFDocument } from 'pdf-lib';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { detectKey, transposeSource } from '@/lib/music';
import { blocksHeight, flowBlocks, layoutSong, loadSongFonts, type Frame } from '@/lib/music/pdf';
import { A4, drawFooters, drawHeading, loadLogo, PAGE_BOTTOM, PAGE_MARGIN } from '@/lib/music/pdf-page';
import { parseMomentsFromPostgreSQL } from '@/lib/utils';
import { getLiturgicalMomentLabel } from '@/lib/constants';
import { getClerkSession } from '@/lib/api-middleware';
import { premiumRequiredResponse, userCanUseFeature } from '@/lib/premium';
import { findSongByIdOrSlug } from '@/lib/data/songs';
import { withRoute } from '@/lib/api/route';

interface PdfSong {
  id: string;
  title: string;
  author: string | null;
  tags: any;
  moments: any;
  mainInstrument: string | null;
  currentVersionId: string | null;
}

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

async function handleGET(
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

    const { song, error: songError } = await findSongByIdOrSlug<PdfSong>(id, 'id, title, author, tags, moments, mainInstrument, currentVersionId', { anySlug: true });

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
    const [fonts, logo] = await Promise.all([loadSongFonts(pdfDoc), showBranding ? loadLogo(pdfDoc) : null]);
    const page = pdfDoc.addPage(A4);
    const [width, height] = A4;

    const source = version.sourceText || '';
    const currentKey = showChords ? detectKey(transposeSource(source, transposition)) : null;
    const moments = parseMomentsFromPostgreSQL(song.moments) ?? [];
    const y = drawHeading(page, fonts, {
      kicker: moments.map((m: string) => getMomentDisplayName(m)).join(' · ') || undefined,
      title: song.title,
      subtitle: song.author ? `por ${song.author}` : undefined,
      aside: currentKey ? `Tom: ${currentKey}` : undefined,
    }, height - PAGE_MARGIN);

    // One column when the song fits on the page, otherwise two columns over as many pages as needed.
    const layout = (columnWidth: number) => layoutSong(source, { fonts, width: columnWidth, fontSize: baseFontSize, showChords, transpose: transposition });
    const fullWidth = width - PAGE_MARGIN * 2;
    const single = layout(fullWidth);
    const columns = blocksHeight(single) <= y - PAGE_BOTTOM ? 1 : 2;
    const gutter = 30;
    const columnWidth = columns === 1 ? fullWidth : (fullWidth - gutter) / 2;

    let frame: Frame = { page, x: PAGE_MARGIN, top: y, bottom: PAGE_BOTTOM };
    let column = 0;
    flowBlocks(columns === 1 ? single : layout(columnWidth), frame, () => {
      column = (column + 1) % columns;
      frame = column > 0
        ? { ...frame, x: PAGE_MARGIN + column * (columnWidth + gutter) }
        : { page: pdfDoc.addPage(A4), x: PAGE_MARGIN, top: height - PAGE_MARGIN, bottom: PAGE_BOTTOM };
      return frame;
    });

    drawFooters(pdfDoc, fonts, showBranding ? { logo } : null);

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

export const GET = withRoute({ auth: 'public' }, handleGET);
