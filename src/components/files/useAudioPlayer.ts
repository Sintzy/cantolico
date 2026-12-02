'use client';

import { useEffect, useRef, useState } from 'react';
import { trackEvent } from '@/lib/umami';

/** Um único áudio a tocar de cada vez. */
export function useAudioPlayer() {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audios = useRef<Map<string, HTMLAudioElement>>(new Map());

  useEffect(() => {
    const created = audios.current;
    return () => created.forEach(audio => audio.pause());
  }, []);

  const toggle = (id: string, url?: string) => {
    if (!url) return;
    if (playingId === id) {
      audios.current.get(id)?.pause();
      setPlayingId(null);
      trackEvent('song_audio_pause', { source: 'file_manager' });
      return;
    }
    audios.current.forEach((audio, otherId) => {
      if (otherId !== id) audio.pause();
    });
    let audio = audios.current.get(id);
    if (!audio) {
      audio = new Audio(url);
      audio.addEventListener('ended', () => setPlayingId(null));
      audios.current.set(id, audio);
    }
    audio.play();
    setPlayingId(id);
    trackEvent('song_audio_play', { source: 'file_manager' });
  };

  return { playingId, toggle };
}
