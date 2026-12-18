import type { FrameRecord, OnionSettings } from '../types';
import { canvasToBlob } from './blob';
import { hexToRgb, strokePoints, strokeShape, type Point, type ShapeKind, type StrokeStyle } from './draw';
import { floodFill } from './floodFill';

export const FRAME_WIDTH = 1920;
export const FRAME_HEIGHT = 1080;

export type DeskView = {
  frameIds: string[];
  thumbs: string[];
  index: number;
  canUndo: boolean;
  canRedo: boolean;
  empty: boolean;
};

const DEFAULT_ONION: OnionSettings = { prev: true, next: false, opacity: 0.4 };

function makeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME_WIDTH;
  canvas.height = FRAME_HEIGHT;
  return canvas;
}

function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `frame-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class FrameStore {
  readonly display: HTMLCanvasElement;
  readonly current: HTMLCanvasElement;
  frames: FrameRecord[] = [];
  index = 0;
  onion: OnionSettings = { ...DEFAULT_ONION };
  suspend = false;
  epoch = 0;

  private readonly displayCtx: CanvasRenderingContext2D;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly preview: HTMLCanvasElement;
  private readonly previewCtx: CanvasRenderingContext2D;
  private readonly snap: HTMLCanvasElement;
  private readonly snapCtx: CanvasRenderingContext2D;
  private readonly ghostPrev: HTMLCanvasElement;
  private readonly ghostPrevCtx: CanvasRenderingContext2D;
  private readonly ghostNext: HTMLCanvasElement;
  private readonly ghostNextCtx: CanvasRenderingContext2D;
  private readonly guideCanvas: HTMLCanvasElement;
  private readonly guideCtx: CanvasRenderingContext2D;
  private readonly flatten: HTMLCanvasElement;
  private readonly flattenCtx: CanvasRenderingContext2D;
  private readonly thumb: HTMLCanvasElement;
  private readonly thumbCtx: CanvasRenderingContext2D;
  private thumbs = new Map<string, string>();
  private undoStack: Blob[] = [];
  private redoStack: Blob[] = [];
  private isEmpty = true;
  private ghostPrevReady = false;
  private ghostNextReady = false;
  private hasGuide = false;
  private previewActive = false;
  private cachedBlank: Blob | null = null;
  private chain: Promise<void> = Promise.resolve();
  private listener: (() => void) | null = null;

  constructor() {
    this.display = makeCanvas();
    this.current = makeCanvas();
    this.base = makeCanvas();
    this.preview = makeCanvas();
    this.snap = makeCanvas();
    this.ghostPrev = makeCanvas();
    this.ghostNext = makeCanvas();
    this.guideCanvas = makeCanvas();
    this.flatten = makeCanvas();
    this.thumb = document.createElement('canvas');
    this.thumb.width = 192;
    this.thumb.height = 108;

    this.displayCtx = must2d(this.display);
    this.ctx = must2d(this.current);
    this.baseCtx = must2d(this.base);
    this.previewCtx = must2d(this.preview);
    this.snapCtx = must2d(this.snap);
    this.ghostPrevCtx = must2d(this.ghostPrev);
    this.ghostNextCtx = must2d(this.ghostNext);
    this.guideCtx = must2d(this.guideCanvas);
    this.flattenCtx = must2d(this.flatten);
    this.thumbCtx = must2d(this.thumb);
    this.displayCtx.imageSmoothingEnabled = true;
    this.thumbCtx.imageSmoothingEnabled = true;
  }

  setListener(listener: () => void): void {
    this.listener = listener;
  }

  view(): DeskView {
    return {
      frameIds: this.frames.map((frame) => frame.id),
      thumbs: this.frames.map((frame) => this.thumbs.get(frame.id) || ''),
      index: this.index,
      canUndo: this.undoStack.length > 1,
      canRedo: this.redoStack.length > 0,
      empty: this.isEmpty,
    };
  }

  setOnion(onion: OnionSettings): void {
    this.onion = onion;
    this.composite();
  }

  async initNew(): Promise<void> {
    const blank = await this.blankBlob();
    const id = uid();
    this.frames = [{ id, png: blank, guide: null }];
    this.index = 0;
    this.undoStack = [blank];
    this.redoStack = [];
    this.isEmpty = true;
    this.epoch += 1;
    this.clearCurrent();
    this.thumbs.set(id, this.thumbFromCanvas(this.current));
    await this.refreshNeighbors();
    this.composite();
    this.emit();
  }

  async restore(frames: FrameRecord[], index: number): Promise<void> {
    this.frames = frames.map((frame) => ({
      id: frame.id,
      png: frame.png,
      guide: frame.guide,
    }));
    this.index = Math.max(0, Math.min(index, this.frames.length - 1));
    this.epoch += 1;
    await this.rebuildThumbs();
    await this.loadCurrentPixels();
  }

  enqueue(task: () => Promise<void>): Promise<void> {
    this.chain = this.chain
      .catch(() => undefined)
      .then(task)
      .catch((error: unknown) => {
        console.error(error);
      });
    return this.chain;
  }

  beginStroke(): void {
    this.baseCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.baseCtx.globalAlpha = 1;
    this.baseCtx.globalCompositeOperation = 'source-over';
    this.baseCtx.drawImage(this.current, 0, 0);
  }

  paintStroke(points: Point[], style: StrokeStyle): void {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.ctx.drawImage(this.base, 0, 0);
    this.ctx.restore();
    strokePoints(this.ctx, points, style);
    this.composite();
  }

  finishStroke(points: Point[], style: StrokeStyle): void {
    this.paintStroke(points, style);
    this.isEmpty = false;
    this.rememberThumb();
    this.emit();
    void this.enqueue(() => this.commitUndo());
  }

  previewShape(kind: ShapeKind, x0: number, y0: number, x1: number, y1: number, color: string, size: number, shift: boolean): void {
    this.previewCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    strokeShape(this.previewCtx, kind, x0, y0, x1, y1, color, size, shift);
    this.previewActive = true;
    this.composite();
  }

  finishShape(kind: ShapeKind, x0: number, y0: number, x1: number, y1: number, color: string, size: number, shift: boolean): void {
    this.previewCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.previewActive = false;
    strokeShape(this.ctx, kind, x0, y0, x1, y1, color, size, shift);
    this.isEmpty = false;
    this.composite();
    this.rememberThumb();
    this.emit();
    void this.enqueue(() => this.commitUndo());
  }

  cancelPreview(): void {
    if (!this.previewActive) return;
    this.previewCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.previewActive = false;
    this.composite();
  }

  fillAt(x: number, y: number, color: string): void {
    const [r, g, b] = hexToRgb(color);
    const image = this.ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    const changed = floodFill(image.data, FRAME_WIDTH, FRAME_HEIGHT, x, y, [r, g, b, 255], 18);
    if (!changed) return;
    this.ctx.putImageData(image, 0, 0);
    this.isEmpty = false;
    this.composite();
    this.rememberThumb();
    this.emit();
    void this.enqueue(() => this.commitUndo());
  }

  undo(): void {
    void this.enqueue(async () => {
      if (this.undoStack.length <= 1) return;
      const current = this.undoStack.pop();
      if (!current) return;
      this.redoStack.push(current);
      const previous = this.undoStack[this.undoStack.length - 1];
      this.frames[this.index].png = previous;
      await this.drawBlob(previous);
      this.isEmpty = this.scanEmpty();
      this.thumbs.set(this.frames[this.index].id, this.thumbFromCanvas(this.current));
      this.composite();
      this.emit();
    });
  }

  redo(): void {
    void this.enqueue(async () => {
      const next = this.redoStack.pop();
      if (!next) return;
      this.undoStack.push(next);
      this.frames[this.index].png = next;
      await this.drawBlob(next);
      this.isEmpty = this.scanEmpty();
      this.thumbs.set(this.frames[this.index].id, this.thumbFromCanvas(this.current));
      this.composite();
      this.emit();
    });
  }

  clearFrame(): void {
    this.epoch += 1;
    void this.enqueue(async () => {
      this.clearCurrent();
      this.cancelPreview();
      this.isEmpty = true;
      await this.commitUndo();
    });
  }

  addFrame(): Promise<number> {
    return this.changeStructure(async () => {
      await this.persistCurrent();
      const id = uid();
      const blank = await this.blankBlob();
      const at = this.index + 1;
      this.frames.splice(at, 0, { id, png: blank, guide: null });
      this.index = at;
      await this.loadCurrentPixels();
      return at;
    });
  }

  duplicateFrame(): Promise<number> {
    return this.changeStructure(async () => {
      await this.persistCurrent();
      const source = this.frames[this.index];
      const id = uid();
      const at = this.index + 1;
      this.frames.splice(at, 0, { id, png: source.png, guide: null });
      this.index = at;
      await this.loadCurrentPixels();
      return at;
    });
  }

  deleteFrame(): Promise<number> {
    return this.changeStructure(async () => {
      if (this.frames.length <= 1) return -1;
      const deleted = this.index;
      this.frames.splice(deleted, 1);
      this.index = Math.min(deleted, this.frames.length - 1);
      await this.loadCurrentPixels();
      return deleted;
    });
  }

  select(index: number): Promise<void> {
    return this.enqueue(async () => {
      if (index === this.index || index < 0 || index >= this.frames.length) return;
      this.epoch += 1;
      this.cancelPreview();
      await this.persistCurrent();
      this.index = index;
      await this.loadCurrentPixels();
    });
  }

  moveFrame(from: number, to: number): Promise<void> {
    return this.enqueue(async () => {
      if (from === to || from < 0 || to < 0 || from >= this.frames.length || to >= this.frames.length) return;
      await this.persistCurrent();
      const currentId = this.frames[this.index].id;
      const [frame] = this.frames.splice(from, 1);
      this.frames.splice(to, 0, frame);
      this.index = Math.max(0, this.frames.findIndex((item) => item.id === currentId));
      await this.refreshNeighbors();
      this.composite();
      this.emit();
    });
  }

  /**
   * Phase 2 entry point. Stores a tracing guide beside the locked original.
   * Drawing tools never call this.
   */
  setGuide(frameIndex: number, guide: Blob | null): Promise<void> {
    return this.enqueue(async () => {
      const frame = this.frames[frameIndex];
      if (!frame) return;
      frame.guide = guide;
      if (frameIndex === this.index) {
        await this.loadGuide();
        this.composite();
      }
      this.emit();
    });
  }

  async flush(): Promise<void> {
    await this.enqueue(async () => {
      await this.persistCurrent();
    });
  }

  async flattenFrame(png: Blob): Promise<Blob> {
    this.flattenCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.flattenCtx.globalAlpha = 1;
    this.flattenCtx.globalCompositeOperation = 'source-over';
    this.flattenCtx.fillStyle = '#ffffff';
    this.flattenCtx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    if (png.size > 0) {
      const bitmap = await createImageBitmap(png);
      this.flattenCtx.drawImage(bitmap, 0, 0);
      bitmap.close();
    }
    return canvasToBlob(this.flatten, 'image/jpeg', 0.92);
  }

  composite(): void {
    if (this.suspend) return;
    const ctx = this.displayCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    if (this.onion.prev && this.ghostPrevReady) {
      ctx.globalAlpha = this.onion.opacity;
      ctx.drawImage(this.ghostPrev, 0, 0);
    }
    if (this.onion.next && this.ghostNextReady) {
      ctx.globalAlpha = Math.min(1, this.onion.opacity * 0.9);
      ctx.drawImage(this.ghostNext, 0, 0);
    }
    ctx.globalAlpha = 1;
    if (this.hasGuide) {
      ctx.globalAlpha = 0.5;
      ctx.drawImage(this.guideCanvas, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(this.current, 0, 0);
    if (this.previewActive) ctx.drawImage(this.preview, 0, 0);
  }

  showBitmap(bitmap: ImageBitmap): void {
    const ctx = this.displayCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    ctx.drawImage(bitmap, 0, 0);
  }

  private async changeStructure(task: () => Promise<number>): Promise<number> {
    let result = -1;
    await this.enqueue(async () => {
      this.epoch += 1;
      this.cancelPreview();
      result = await task();
    });
    return result;
  }

  private async loadCurrentPixels(): Promise<void> {
    const frame = this.frames[this.index];
    await this.drawBlob(frame.png);
    this.undoStack = [frame.png];
    this.redoStack = [];
    this.isEmpty = this.scanEmpty();
    this.thumbs.set(frame.id, this.thumbFromCanvas(this.current));
    await this.refreshNeighbors();
    this.composite();
    this.emit();
  }

  private async commitUndo(): Promise<void> {
    this.snapCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.snapCtx.drawImage(this.current, 0, 0);
    const blob = await canvasToBlob(this.snap, 'image/png');
    const frame = this.frames[this.index];
    frame.png = blob;
    this.undoStack.push(blob);
    if (this.undoStack.length > 10) this.undoStack.shift();
    this.redoStack = [];
    this.thumbs.set(frame.id, this.thumbFromCanvas(this.current));
    this.emit();
  }

  private async persistCurrent(): Promise<void> {
    this.snapCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.snapCtx.drawImage(this.current, 0, 0);
    const blob = await canvasToBlob(this.snap, 'image/png');
    const frame = this.frames[this.index];
    frame.png = blob;
    this.thumbs.set(frame.id, this.thumbFromCanvas(this.current));
    if (this.undoStack.length === 0) this.undoStack = [blob];
    else this.undoStack[this.undoStack.length - 1] = blob;
  }

  private async refreshNeighbors(): Promise<void> {
    const prev = this.index > 0 ? this.frames[this.index - 1].png : null;
    const next = this.index < this.frames.length - 1 ? this.frames[this.index + 1].png : null;
    this.ghostPrevReady = await paintGhost(this.ghostPrevCtx, prev, 'rgba(30, 90, 255, 0.72)');
    this.ghostNextReady = await paintGhost(this.ghostNextCtx, next, 'rgba(220, 40, 50, 0.68)');
    await this.loadGuide();
  }

  private async loadGuide(): Promise<void> {
    this.guideCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.hasGuide = false;
    const guide = this.frames[this.index]?.guide;
    if (!guide || guide.size === 0) return;
    try {
      const bitmap = await createImageBitmap(guide);
      this.guideCtx.drawImage(bitmap, 0, 0);
      bitmap.close();
      this.hasGuide = true;
    } catch (error) {
      console.error(error);
    }
  }

  private async rebuildThumbs(): Promise<void> {
    for (const frame of this.frames) {
      try {
        const bitmap = await createImageBitmap(frame.png);
        this.thumbCtx.fillStyle = '#ffffff';
        this.thumbCtx.fillRect(0, 0, this.thumb.width, this.thumb.height);
        this.thumbCtx.drawImage(bitmap, 0, 0, this.thumb.width, this.thumb.height);
        bitmap.close();
        this.thumbs.set(frame.id, this.thumb.toDataURL('image/jpeg', 0.72));
      } catch (error) {
        console.error(error);
      }
    }
  }

  private async drawBlob(blob: Blob): Promise<void> {
    this.clearCurrent();
    if (!blob || blob.size === 0) return;
    const bitmap = await createImageBitmap(blob);
    this.ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
  }

  private clearCurrent(): void {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    this.ctx.restore();
  }

  private scanEmpty(): boolean {
    const data = this.ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 12) return false;
    }
    return true;
  }

  private rememberThumb(): void {
    const frame = this.frames[this.index];
    if (!frame) return;
    this.thumbs.set(frame.id, this.thumbFromCanvas(this.current));
  }

  private thumbFromCanvas(source: HTMLCanvasElement): string {
    this.thumbCtx.fillStyle = '#ffffff';
    this.thumbCtx.fillRect(0, 0, this.thumb.width, this.thumb.height);
    this.thumbCtx.drawImage(source, 0, 0, this.thumb.width, this.thumb.height);
    return this.thumb.toDataURL('image/jpeg', 0.72);
  }

  private async blankBlob(): Promise<Blob> {
    if (this.cachedBlank) return this.cachedBlank;
    const canvas = makeCanvas();
    this.cachedBlank = await canvasToBlob(canvas, 'image/png');
    return this.cachedBlank;
  }

  private emit(): void {
    this.listener?.();
  }
}

function must2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not open a drawing canvas.');
  return ctx;
}

async function paintGhost(
  ctx: CanvasRenderingContext2D,
  blob: Blob | null,
  tint: string,
): Promise<boolean> {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  if (!blob || blob.size === 0) {
    ctx.restore();
    return false;
  }
  try {
    const bitmap = await createImageBitmap(blob);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  } catch (error) {
    console.error(error);
    ctx.restore();
    return false;
  }
  ctx.restore();
  return true;
}
