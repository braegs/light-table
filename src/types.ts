export type ToolName = 'pencil' | 'marker' | 'eraser' | 'fill' | 'line' | 'circle' | 'rect';

export type TrackName = 'sfx' | 'music';

export type Fps = 6 | 8 | 12 | 24;

export type PlayMode = 'upto' | 'all';

export type OnionSettings = {
  prev: boolean;
  next: boolean;
  opacity: number;
};

export type Clip = {
  id: string;
  soundId: string;
  name: string;
  track: TrackName;
  startFrame: number;
  durationSec: number;
  volume: number;
};

export type CustomSound = {
  id: string;
  name: string;
  mime: string;
  blob: Blob;
  durationSec: number;
};

export type FrameRecord = {
  id: string;
  /** Locked hand-drawn original. Drawing tools are the only writers. */
  png: Blob;
  /**
   * Optional Phase 2 tracing guide. Never flattened into `png`
   * and never burned into the exported cartoon by itself.
   */
  guide: Blob | null;
};
