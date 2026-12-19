import type { Clip } from '../types';
import { extensionForMime } from './recorder';

export type ExportClip = {
  blob: Blob;
  filename: string;
  startFrame: number;
  volume: number;
};

export type ExportResult = {
  blob: Blob
  accel: 'gpu' | 'cpu'
  encoder: string
}

export async function requestMp4(options: {
  name: string
  fps: number
  frames: Blob[]
  repeats: number[]
  holdFrames: number
  clips: ExportClip[]
  onProgress: (phase: 'upload' | 'build', ratio: number) => void
}): Promise<ExportResult> {
  const manifest = {
    name: options.name,
    fps: options.fps,
    repeats: options.repeats,
    holdFrames: options.holdFrames,
    clips: options.clips.map((clip, audioIndex) => ({
      audioIndex,
      startFrame: clip.startFrame,
      volume: clip.volume,
    })),
  }
  const body = new FormData();
  body.append('manifest', JSON.stringify(manifest));
  for (const frame of options.frames) body.append('frame', frame, 'frame.jpg');
  for (const clip of options.clips) body.append('audio', clip.blob, clip.filename);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/export');
    xhr.responseType = 'blob';
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress('upload', event.loaded / event.total);
    };
    xhr.upload.onload = () => options.onProgress('build', 1);
    xhr.onload = () => {
      const blob = xhr.response as Blob;
      if (xhr.status >= 200 && xhr.status < 300) {
        const accelHeader = (xhr.getResponseHeader('X-Light-Table-Accel') || '').toLowerCase()
        resolve({
          blob,
          accel: accelHeader === 'gpu' ? 'gpu' : 'cpu',
          encoder: xhr.getResponseHeader('X-Light-Table-Encoder') || 'libx264',
        })
        return
      }
      blob.text().then(
        (text) => reject(new Error(shortError(text))),
        () => reject(new Error('The video maker had a problem. Try again.')),
      );
    };
    xhr.onerror = () => reject(new Error('Could not reach the studio server. Keep this page open on the studio computer and try again.'));
    xhr.send(body);
  });
}

function shortError(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    /* plain text */
  }
  const trimmed = text.trim();
  if (!trimmed) return 'The video maker had a problem. Try again.';
  return trimmed.slice(0, 240);
}

export async function clipToExport(clip: Clip, source: { blob: Blob; mime: string; filename: string } | null, builtinUrl: string | null): Promise<ExportClip | null> {
  if (source) {
    const ext = extensionForMime(source.mime, source.filename);
    return {
      blob: source.blob,
      filename: `${clip.id}.${ext}`,
      startFrame: clip.startFrame,
      volume: clip.volume,
    };
  }
  if (!builtinUrl) return null;
  const response = await fetch(builtinUrl);
  if (!response.ok) return null;
  const blob = await response.blob();
  return {
    blob,
    filename: `${clip.id}.wav`,
    startFrame: clip.startFrame,
    volume: clip.volume,
  };
}
