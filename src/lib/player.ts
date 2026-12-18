import type { AudioEngine } from './audioEngine';
import type { FrameStore } from './frameStore';
import type { Clip } from '../types';

export type PlayController = {
  stop: () => void;
  done: Promise<void>;
};

export function playCartoon(options: {
  store: FrameStore;
  audio: AudioEngine;
  from: number;
  to: number;
  fps: number;
  clips: Clip[];
  durationSec: number;
  onFrame: (index: number) => void;
}): PlayController {
  const { store, audio, from, to, fps, clips, durationSec, onFrame } = options;
  let stopped = false;
  let raf = 0;
  let stopAudio = () => {};
  const bitmaps = new Map<number, ImageBitmap>();
  const decoding = new Map<number, Promise<void>>();

  const decode = (index: number) => {
    if (index < from || index > to || bitmaps.has(index) || decoding.has(index)) return;
    const blob = store.frames[index]?.png;
    if (!blob) return;
    const job = createImageBitmap(blob)
      .then((bitmap) => {
        bitmaps.set(index, bitmap);
      })
      .catch((error: unknown) => {
        console.error(error);
      })
      .finally(() => {
        decoding.delete(index);
      });
    decoding.set(index, job);
  };

  const done = (async () => {
    await audio.resume();
    store.suspend = true;
    decode(from);
    if (from + 1 <= to) decode(from + 1);
    await decoding.get(from);
    if (stopped) return;
    const playback = audio.playClips(clips, fps, from, to, durationSec);
    stopAudio = playback.stop;
    const start = playback.startAt;
    const visualEnd = (to - from + 1) / fps;

    await new Promise<void>((resolve) => {
      const tick = () => {
        if (stopped) {
          resolve();
          return;
        }
        const elapsed = audio.clock() - start;
        if (elapsed < 0) {
          const first = bitmaps.get(from);
          if (first) store.showBitmap(first);
          onFrame(from);
          raf = requestAnimationFrame(tick);
          return;
        }
        if (elapsed >= durationSec) {
          const last = bitmaps.get(to);
          if (last) store.showBitmap(last);
          onFrame(to);
          resolve();
          return;
        }
        const local = Math.max(0, elapsed);
        const index = local >= visualEnd ? to : Math.min(to, from + Math.floor(local * fps));
        decode(index + 1);
        const bitmap = bitmaps.get(index);
        if (bitmap) {
          store.showBitmap(bitmap);
          onFrame(index);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
  })()
    .catch((error: unknown) => {
      console.error(error);
    })
    .finally(() => {
      cancelAnimationFrame(raf);
      stopAudio();
      for (const bitmap of bitmaps.values()) bitmap.close();
      bitmaps.clear();
      store.suspend = false;
      store.composite();
    });

  return {
    done,
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stopAudio();
    },
  };
}
