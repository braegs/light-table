import { base64ToBlob, blobToBase64 } from './blob';
import type { SavedProject } from './idb';
import type { Clip, CustomSound, Fps, OnionSettings, PlayMode } from '../types';

export const PROJECT_FORMAT = 'light-table-project';

type FileFrame = { id: string; pngBase64: string; guideBase64: string | null };
type FileSound = { id: string; name: string; mime: string; base64: string; durationSec: number };

export type ProjectFile = {
  format: typeof PROJECT_FORMAT;
  version: 1;
  name: string;
  fps: Fps;
  playMode: PlayMode;
  onion: OnionSettings;
  currentIndex: number;
  width: 1920;
  height: 1080;
  frames: FileFrame[];
  clips: Clip[];
  customSounds: FileSound[];
};

const FPS: Fps[] = [6, 8, 12, 24];

function asFps(value: unknown): Fps {
  return FPS.includes(value as Fps) ? (value as Fps) : 12;
}

export async function buildProjectFile(project: SavedProject): Promise<Blob> {
  const frames: FileFrame[] = [];
  for (const frame of project.frames) {
    frames.push({
      id: frame.id,
      pngBase64: await blobToBase64(frame.png),
      guideBase64: frame.guide ? await blobToBase64(frame.guide) : null,
    });
  }
  const customSounds: FileSound[] = [];
  for (const sound of project.customSounds) {
    customSounds.push({
      id: sound.id,
      name: sound.name,
      mime: sound.mime,
      base64: await blobToBase64(sound.blob),
      durationSec: sound.durationSec,
    });
  }
  const file: ProjectFile = {
    format: PROJECT_FORMAT,
    version: 1,
    name: project.name,
    fps: project.fps,
    playMode: project.playMode,
    onion: project.onion,
    currentIndex: project.currentIndex,
    width: 1920,
    height: 1080,
    frames,
    clips: project.clips,
    customSounds,
  };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export async function readProjectFile(file: Blob): Promise<SavedProject> {
  const text = await file.text();
  let parsed: ProjectFile;
  try {
    parsed = JSON.parse(text) as ProjectFile;
  } catch {
    throw new Error('That file is not a Light Table cartoon.');
  }
  if (parsed.format !== PROJECT_FORMAT || parsed.version !== 1 || !Array.isArray(parsed.frames) || parsed.frames.length === 0) {
    throw new Error('That file is not a Light Table cartoon.');
  }
  const frames = parsed.frames.map((frame) => ({
    id: String(frame.id),
    png: base64ToBlob(frame.pngBase64, 'image/png'),
    guide: frame.guideBase64 ? base64ToBlob(frame.guideBase64, 'image/png') : null,
  }));
  const customSounds: CustomSound[] = (parsed.customSounds || []).map((sound) => ({
    id: String(sound.id),
    name: String(sound.name || 'My sound'),
    mime: String(sound.mime || 'audio/mpeg'),
    blob: base64ToBlob(sound.base64, sound.mime || 'application/octet-stream'),
    durationSec: Number(sound.durationSec) || 1,
  }));
  const clips: Clip[] = Array.isArray(parsed.clips) ? parsed.clips : [];
  return {
    version: 1,
    name: String(parsed.name || 'My Cartoon'),
    fps: asFps(parsed.fps),
    playMode: parsed.playMode === 'all' ? 'all' : 'upto',
    onion: {
      prev: parsed.onion?.prev !== false,
      next: !!parsed.onion?.next,
      opacity: clamp(Number(parsed.onion?.opacity) || 0.4, 0.05, 0.8),
    },
    currentIndex: clamp(Number(parsed.currentIndex) || 0, 0, frames.length - 1),
    frames,
    clips: clips
      .filter((clip) => clip && (clip.track === 'sfx' || clip.track === 'music') && clip.soundId)
      .map((clip) => ({
        id: String(clip.id),
        soundId: String(clip.soundId),
        name: String(clip.name || 'Sound'),
        track: clip.track,
        startFrame: Math.max(0, Math.floor(Number(clip.startFrame) || 0)),
        durationSec: Math.max(0.05, Number(clip.durationSec) || 1),
        volume: clamp(Number(clip.volume) || 0.8, 0, 1),
      })),
    customSounds,
    savedAt: Date.now(),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
