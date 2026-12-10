/** HTML rendering of a parsed song. All user text is escaped here. */
import { chordLabel, type Chord } from './chords';
import {
  isInstrumentalSection,
  parseSong,
  transposeSource,
  type ChordItem,
  type LyricSegment,
  type TextSpan,
} from './song';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function spanHtml(span: TextSpan): string {
  let html = escapeHtml(span.text);
  if (span.annotation) html = `<span class="annotation">${html}</span>`;
  if (span.underline) html = `<u>${html}</u>`;
  if (span.italic) html = `<em>${html}</em>`;
  if (span.bold) html = `<strong>${html}</strong>`;
  return html;
}

const textHtml = (segment: LyricSegment) => segment.spans.map(spanHtml).join('');
const chordName = (chord: Chord) => escapeHtml(chordLabel(chord));
const chordClass = (chord: Chord) => (chord.passing ? 'ch ch-passing' : 'ch');
const paren = (value?: string) => (value ? `<span class="ch-paren">${value}</span>` : '');

function chordRow(items: ChordItem[], className: string): string {
  const content = items
    .map(item => (item.kind === 'chord'
      ? `<b class="${chordClass(item.chord)}">${chordName(item.chord)}</b>`
      : `<span class="chord-note">${escapeHtml(item.text)}</span>`))
    .join('');
  return `<div class="${className}">${content}</div>`;
}

function lyricHtml(segments: LyricSegment[]): string {
  if (!segments.some(segment => segment.chord)) {
    return `<p class="lyric">${segments.map(textHtml).join('')}</p>`;
  }
  const content = segments
    .map(segment => {
      const chord = segment.chord
        ? `<b class="${chordClass(segment.chord)}">${paren(segment.open)}${chordName(segment.chord)}${paren(segment.close)}</b>`
        : '';
      return `<span class="cw">${chord}<span class="tx">${textHtml(segment)}</span></span>`;
    })
    .join('');
  return `<p class="cl">${content}</p>`;
}

export interface RenderOptions {
  showChords?: boolean;
  transpose?: number;
}

export function renderSongHtml(source: string, { showChords = true, transpose = 0 }: RenderOptions = {}): string {
  const { lines } = parseSong(showChords ? transposeSource(source, transpose) : source);
  const html: string[] = [];

  lines.forEach((line, index) => {
    switch (line.kind) {
      case 'blank':
        html.push('<div class="stanza-break"></div>');
        break;
      case 'section':
        if (showChords || !isInstrumentalSection(lines, index)) {
          html.push(`<div class="section-label">${escapeHtml(line.label)}</div>`);
        }
        break;
      case 'passage':
        if (!showChords) break;
        if (line.label) html.push(`<div class="section-label">${escapeHtml(line.label)}</div>`);
        html.push(chordRow(line.items, 'chord-passage'));
        break;
      case 'lyric': {
        if (!showChords) {
          const text = line.segments.map(textHtml).join('');
          if (text.trim()) html.push(`<p class="lyric">${text}</p>`);
          break;
        }
        const lyric = lyricHtml(line.segments);
        html.push(line.group
          ? `<div class="chord-section">${chordRow(line.group, 'chord-group')}${lyric}</div>`
          : lyric);
        break;
      }
    }
  });

  return `<div class="song-sheet">${html.join('\n')}</div>`;
}
