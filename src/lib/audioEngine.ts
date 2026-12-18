import type { Clip } from '../types';

type ScheduledPlayback = { stop: () => void; startAt: number };

function makeContext(): AudioContext {
  const legacy = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Ctor = window.AudioContext || legacy.webkitAudioContext;
  if (!Ctor) throw new Error('This browser cannot play sound.');
  return new Ctor();
}

export class AudioEngine {
  readonly ctx: AudioContext;
  private buffers = new Map<string, AudioBuffer>();
  private previewNodes: AudioBufferSourceNode[] = [];
  private playNodes: AudioBufferSourceNode[] = [];

  constructor() {
    this.ctx = makeContext();
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  duration(id: string): number {
    return this.buffers.get(id)?.duration ?? 0;
  }

  has(id: string): boolean {
    return this.buffers.has(id);
  }

  async loadUrl(id: string, url: string): Promise<number> {
    const cached = this.buffers.get(id);
    if (cached) return cached.duration;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}`);
    const encoded = await response.arrayBuffer();
    const buffer = await this.ctx.decodeAudioData(encoded);
    this.buffers.set(id, buffer);
    return buffer.duration;
  }

  async loadBlob(id: string, blob: Blob): Promise<number> {
    const copy = await blob.arrayBuffer();
    const buffer = await this.ctx.decodeAudioData(copy.slice(0));
    this.buffers.set(id, buffer);
    return buffer.duration;
  }

  preview(id: string): void {
    this.stopPreview();
    const buffer = this.buffers.get(id);
    if (!buffer) return;
    void this.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.9;
    source.connect(gain).connect(this.ctx.destination);
    source.start();
    this.previewNodes.push(source);
    source.onended = () => {
      this.previewNodes = this.previewNodes.filter((node) => node !== source);
    };
  }

  stopPreview(): void {
    for (const node of this.previewNodes) {
      try {
        node.stop();
      } catch {
        /* already stopped */
      }
    }
    this.previewNodes = [];
  }

  /**
   * Schedule clips that start inside the played frame range.
   * Returns a stop function. Playback is aligned to the audio clock.
   */
  playClips(clips: Clip[], fps: number, fromFrame: number, toFrame: number, durationSec: number): ScheduledPlayback {
    this.stopPlayback();
    const t0 = this.ctx.currentTime + 0.06;
    const endAt = t0 + durationSec;
    for (const clip of clips) {
      if (clip.startFrame < fromFrame || clip.startFrame > toFrame) continue;
      const buffer = this.buffers.get(clip.soundId);
      if (!buffer) continue;
      const when = t0 + (clip.startFrame - fromFrame) / fps;
      if (when >= endAt - 0.01) continue;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, clip.volume));
      source.connect(gain).connect(this.ctx.destination);
      source.start(when);
      try {
        source.stop(endAt);
      } catch {
        /* ignore */
      }
      this.playNodes.push(source);
    }
    return { stop: () => this.stopPlayback(), startAt: t0 };
  }

  clock(): number {
    return this.ctx.currentTime;
  }

  stopPlayback(): void {
    for (const node of this.playNodes) {
      try {
        node.stop();
      } catch {
        /* already stopped */
      }
    }
    this.playNodes = [];
  }
}
