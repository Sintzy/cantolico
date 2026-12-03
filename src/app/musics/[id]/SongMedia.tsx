"use client";

import { useState } from 'react';
import { Download, Music, Youtube } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { PublicSongFile } from '@/lib/data/songs';
import { isHttp, spotifyEmbed, youtubeId } from '@/lib/media-links';
import { SectionTitle } from './titles';

const card = 'bg-white rounded-2xl p-6 md:p-10 border border-stone-200';

export function SongLinks({ title, spotifyLink, youtubeLink }: { title: string; spotifyLink?: string | null; youtubeLink?: string | null }) {
  const spotify = spotifyLink ? spotifyEmbed(spotifyLink) : null;
  const video = youtubeLink ? youtubeId(youtubeLink) : null;
  return (
    <>
      {spotify && spotifyLink && (
        <section className={card}>
          <SectionTitle>Spotify</SectionTitle>
          <div className="mt-4 h-[152px] max-w-2xl mx-auto overflow-hidden rounded-lg shadow">
            <iframe src={spotify} title={`${title} no Spotify`} className="h-full w-full" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
          </div>
          {isHttp(spotifyLink) && (
            <a href={spotifyLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-emerald-700 mt-2 text-sm hover:underline dark:text-emerald-400"><Music className="h-4 w-4" aria-hidden="true" /> Abrir no Spotify</a>
          )}
        </section>
      )}
      {video && youtubeLink && (
        <section className={card}>
          <SectionTitle>YouTube</SectionTitle>
          <div className="mt-4 aspect-video max-w-2xl mx-auto rounded-lg overflow-hidden shadow">
            <iframe src={`https://www.youtube-nocookie.com/embed/${video}`} title={`${title} no YouTube`} className="h-full w-full" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
          </div>
          {isHttp(youtubeLink) && (
            <a href={youtubeLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-rose-700 mt-2 text-sm hover:underline"><Youtube className="h-4 w-4" aria-hidden="true" /> Abrir no YouTube</a>
          )}
        </section>
      )}
    </>
  );
}

export function SongFiles({ files }: { files: PublicSongFile[] }) {
  const [selected, setSelected] = useState(0);
  const scores = files.filter(file => file.fileType === 'PDF');
  const recordings = files.filter(file => file.fileType === 'AUDIO');
  const score = scores[selected] ?? scores[0];
  if (!scores.length && !recordings.length) return null;

  return (
    <section className={`${card} space-y-8`}>
      {score && (
        <div className="space-y-4">
          <SectionTitle>Partituras</SectionTitle>
          {scores.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-2">
              {scores.map((file, index) => (
                <Button key={file.id} size="sm" variant={file === score ? 'default' : 'outline'} aria-pressed={file === score} className="shrink-0 min-h-11" onClick={() => setSelected(index)}>
                  {file.description || `PDF ${index + 1}`}
                </Button>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-stone-900 truncate">{score.description || 'Partitura'}</h3>
            <Button asChild variant="outline" size="sm" className="gap-1.5 shrink-0">
              <a href={score.signedUrl} target="_blank" rel="noopener noreferrer" download>
                <Download className="h-4 w-4" aria-hidden="true" /> Download
              </a>
            </Button>
          </div>
          <div className="rounded-lg overflow-hidden border border-stone-200 bg-stone-50">
            <iframe src={`${score.signedUrl}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`} title={score.description || 'Partitura'} className="w-full h-[calc(100vh-280px)] min-h-[400px] max-h-[900px]" />
          </div>
        </div>
      )}
      {recordings.length > 0 && (
        <div className="space-y-4">
          <SectionTitle>Áudios</SectionTitle>
          {recordings.map(file => (
            <div key={file.id} className="rounded-xl border border-stone-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-stone-900 truncate">{file.description || file.fileName}</p>
                <a href={file.signedUrl} download className="p-2 text-stone-600 hover:text-stone-900" aria-label={`Descarregar ${file.description || file.fileName}`}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <audio controls preload="metadata" className="w-full mt-2" src={file.signedUrl}>
                O seu navegador não suporta o elemento de áudio.
              </audio>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
