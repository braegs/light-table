import type { FrameRecord, LayerRecord, OnionSettings, TextItem } from '../types'
import { canvasToBlob, decodeImage, releaseImage } from './blob'
import { hexToRgb, strokePoints, strokeShape, type Point, type ShapeKind, type StrokeStyle } from './draw'
import { floodFill } from './floodFill'
import { BG_ID, defaultLayers, FG_ID, MID_ID, type DeskProject } from './migrate'
import { drawTextItem, hitText, textBox } from './textDraw'

export const FRAME_WIDTH = 1920
export const FRAME_HEIGHT = 1080
export const MAX_LAYERS = 8
export const MAX_HISTORY = 48

export type DeskView = {
  frameIds: string[]
  holds: number[]
  thumbs: string[]
  index: number
  canUndo: boolean
  canRedo: boolean
  empty: boolean
  layers: LayerRecord[]
  activeLayerId: string
  selectedTextId: string | null
  floating: boolean
}

type Snapshot = {
  layers: LayerRecord[]
  frames: FrameRecord[]
  heldDraw: Record<string, Blob>
  heldText: Record<string, TextItem[]>
  index: number
  activeLayerId: string
  selectedTextId: string | null
}

const DEFAULT_ONION: OnionSettings = { prev: true, next: false, opacity: 0.4 }

function sourceSize(image: CanvasImageSource): { w: number; h: number } {
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) return { w: image.width, h: image.height }
  if (image instanceof HTMLImageElement || image instanceof HTMLCanvasElement || image instanceof HTMLVideoElement) {
    return { w: image.width || FRAME_WIDTH, h: image.height || FRAME_HEIGHT }
  }
  return { w: FRAME_WIDTH, h: FRAME_HEIGHT }
}

function makeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = FRAME_WIDTH
  canvas.height = FRAME_HEIGHT
  return canvas
}

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `${prefix}-${crypto.randomUUID()}`
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function copyLayers(layers: LayerRecord[]): LayerRecord[] {
  return layers.map((layer) => ({ ...layer }))
}

function copyText(map: Record<string, TextItem[]>): Record<string, TextItem[]> {
  const next: Record<string, TextItem[]> = {}
  for (const key of Object.keys(map)) next[key] = (map[key] || []).map((item) => ({ ...item }))
  return next
}

export class FrameStore {
  readonly display: HTMLCanvasElement
  frames: FrameRecord[] = []
  layers: LayerRecord[] = []
  index = 0
  activeLayerId = MID_ID
  onion: OnionSettings = { ...DEFAULT_ONION }
  suspend = false
  epoch = 0
  selectedTextId: string | null = null

  private readonly displayCtx: CanvasRenderingContext2D
  private readonly current: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly base: HTMLCanvasElement
  private readonly baseCtx: CanvasRenderingContext2D
  private readonly preview: HTMLCanvasElement
  private readonly previewCtx: CanvasRenderingContext2D
  private readonly sel: HTMLCanvasElement
  private readonly selCtx: CanvasRenderingContext2D
  private readonly shift: HTMLCanvasElement
  private readonly shiftCtx: CanvasRenderingContext2D
  private readonly ghostPrev: HTMLCanvasElement
  private readonly ghostPrevCtx: CanvasRenderingContext2D
  private readonly ghostNext: HTMLCanvasElement
  private readonly ghostNextCtx: CanvasRenderingContext2D
  private readonly guideCanvas: HTMLCanvasElement
  private readonly guideCtx: CanvasRenderingContext2D
  private readonly flatten: HTMLCanvasElement
  private readonly flattenCtx: CanvasRenderingContext2D
  private readonly thumb: HTMLCanvasElement
  private readonly thumbCtx: CanvasRenderingContext2D
  private readonly cache = new Map<string, HTMLCanvasElement>()
  private heldDraw: Record<string, Blob> = {}
  private heldText: Record<string, TextItem[]> = {}
  private thumbs = new Map<string, string>()
  private past: { before: Snapshot; after: Snapshot }[] = []
  private future: { before: Snapshot; after: Snapshot }[] = []
  private gestureBefore: Snapshot | null = null
  private armed: Snapshot | null = null
  private floating = false
  private isEmpty = true
  private ghostPrevReady = false
  private ghostNextReady = false
  private hasGuide = false
  private previewActive = false
  private cachedBlank: Blob | null = null
  private chain: Promise<void> = Promise.resolve()
  private listener: (() => void) | null = null

  constructor() {
    this.display = makeCanvas()
    this.current = makeCanvas()
    this.base = makeCanvas()
    this.preview = makeCanvas()
    this.sel = makeCanvas()
    this.shift = makeCanvas()
    this.ghostPrev = makeCanvas()
    this.ghostNext = makeCanvas()
    this.guideCanvas = makeCanvas()
    this.flatten = makeCanvas()
    this.thumb = document.createElement('canvas')
    this.thumb.width = 192
    this.thumb.height = 108
    this.displayCtx = must2d(this.display)
    this.ctx = must2d(this.current)
    this.baseCtx = must2d(this.base)
    this.previewCtx = must2d(this.preview)
    this.selCtx = must2d(this.sel)
    this.shiftCtx = must2d(this.shift)
    this.ghostPrevCtx = must2d(this.ghostPrev)
    this.ghostNextCtx = must2d(this.ghostNext)
    this.guideCtx = must2d(this.guideCanvas)
    this.flattenCtx = must2d(this.flatten)
    this.thumbCtx = must2d(this.thumb)
    this.displayCtx.imageSmoothingEnabled = true
    this.thumbCtx.imageSmoothingEnabled = true
  }

  setListener(listener: () => void): void {
    this.listener = listener
  }

  view(): DeskView {
    return {
      frameIds: this.frames.map((frame) => frame.id),
      holds: this.frames.map((frame) => frame.hold),
      thumbs: this.frames.map((frame) => this.thumbs.get(frame.id) || ''),
      index: this.index,
      canUndo: this.past.length > 0 || this.floating,
      canRedo: this.future.length > 0,
      empty: this.isEmpty,
      layers: copyLayers(this.layers),
      activeLayerId: this.activeLayerId,
      selectedTextId: this.selectedTextId,
      floating: this.floating,
    }
  }

  project(): DeskProject {
    return {
      version: 2,
      name: '',
      fps: 12,
      playMode: 'upto',
      onion: { ...this.onion },
      currentIndex: this.index,
      layers: copyLayers(this.layers),
      activeLayerId: this.activeLayerId,
      heldDraw: { ...this.heldDraw },
      heldText: copyText(this.heldText),
      frames: this.frames.map((frame) => ({
        id: frame.id,
        hold: frame.hold,
        guide: frame.guide,
        draw: { ...frame.draw },
        text: copyText(frame.text),
      })),
      clips: [],
      customSounds: [],
      savedAt: Date.now(),
    }
  }

  textItems(): TextItem[] {
    const items: TextItem[] = []
    for (const layer of this.layers) {
      if (layer.kind !== 'text') continue
      const list = layer.hold ? this.heldText[layer.id] || [] : this.frames[this.index]?.text[layer.id] || []
      items.push(...list.map((item) => ({ ...item, id: item.id })))
    }
    return items
  }

  selectedText(): TextItem | null {
    if (!this.selectedTextId) return null
    return this.textItems().find((item) => item.id === this.selectedTextId) || null
  }

  setOnion(onion: OnionSettings): void {
    this.onion = onion
    this.composite()
  }

  async initNew(): Promise<void> {
    const blank = await this.blankBlob()
    this.layers = defaultLayers()
    this.activeLayerId = MID_ID
    this.heldDraw = { [BG_ID]: blank }
    this.heldText = {}
    this.frames = [{ id: uid('frame'), hold: 1, draw: { [MID_ID]: blank, [FG_ID]: blank }, text: {}, guide: null }]
    this.index = 0
    this.past = []
    this.future = []
    this.selectedTextId = null
    this.floating = false
    this.gestureBefore = null
    this.epoch += 1
    await this.loadActive()
  }

  async restore(project: DeskProject): Promise<void> {
    this.layers = copyLayers(project.layers)
    this.activeLayerId = project.activeLayerId
    this.heldDraw = { ...project.heldDraw }
    this.heldText = copyText(project.heldText)
    this.frames = project.frames.map((frame) => ({
      id: frame.id,
      hold: frame.hold,
      guide: frame.guide,
      draw: { ...frame.draw },
      text: copyText(frame.text),
    }))
    this.index = Math.max(0, Math.min(project.currentIndex, this.frames.length - 1))
    this.onion = { ...project.onion }
    this.past = []
    this.future = []
    this.selectedTextId = null
    this.floating = false
    this.gestureBefore = null
    this.epoch += 1
    this.cache.clear()
    await this.rebuildThumbs()
    await this.loadActive()
  }

  enqueue(task: () => Promise<void>): Promise<void> {
    this.chain = this.chain
      .catch(() => undefined)
      .then(task)
      .catch((error: unknown) => {
        console.error(error)
      })
    return this.chain
  }

  canDraw(): boolean {
    const layer = this.active()
    return !!layer && layer.kind === 'draw' && layer.visible && !layer.locked
  }

  beginStroke(): void {
    if (!this.canDraw()) return
    void this.bakeFloating()
    this.baseCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.baseCtx.globalAlpha = 1
    this.baseCtx.globalCompositeOperation = 'source-over'
    this.baseCtx.drawImage(this.current, 0, 0)
  }

  paintStroke(points: Point[], style: StrokeStyle): void {
    if (!this.canDraw()) return
    this.ctx.save()
    this.ctx.setTransform(1, 0, 0, 1, 0, 0)
    this.ctx.globalAlpha = 1
    this.ctx.globalCompositeOperation = 'source-over'
    this.ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.ctx.drawImage(this.base, 0, 0)
    this.ctx.restore()
    strokePoints(this.ctx, points, style)
    this.composite()
  }

  finishStroke(points: Point[], style: StrokeStyle): void {
    if (!this.canDraw()) return
    const before = this.snapshot()
    this.paintStroke(points, style)
    this.isEmpty = false
    this.rememberThumb()
    this.emit()
    void this.enqueue(() => this.commitHistory(before))
  }

  previewShape(kind: ShapeKind, x0: number, y0: number, x1: number, y1: number, color: string, size: number, shift: boolean): void {
    if (!this.canDraw()) return
    this.previewCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    strokeShape(this.previewCtx, kind, x0, y0, x1, y1, color, size, shift)
    this.previewActive = true
    this.composite()
  }

  finishShape(kind: ShapeKind, x0: number, y0: number, x1: number, y1: number, color: string, size: number, shift: boolean): void {
    if (!this.canDraw()) return
    const before = this.snapshot()
    this.previewCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.previewActive = false
    strokeShape(this.ctx, kind, x0, y0, x1, y1, color, size, shift)
    this.isEmpty = false
    this.composite()
    this.rememberThumb()
    this.emit()
    void this.enqueue(() => this.commitHistory(before))
  }

  cancelPreview(): void {
    if (!this.previewActive) return
    this.previewCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.previewActive = false
    this.composite()
  }

  fillAt(x: number, y: number, color: string): void {
    if (!this.canDraw()) return
    const before = this.snapshot()
    const [r, g, b] = hexToRgb(color)
    const image = this.ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    const changed = floodFill(image.data, FRAME_WIDTH, FRAME_HEIGHT, x, y, [r, g, b, 255], 32, true)
    if (!changed) return
    this.ctx.putImageData(image, 0, 0)
    this.isEmpty = false
    this.composite()
    this.rememberThumb()
    this.emit()
    void this.enqueue(() => this.commitHistory(before))
  }

  pickColor(x: number, y: number): string | null {
    const px = Math.max(0, Math.min(FRAME_WIDTH - 1, Math.floor(x)))
    const py = Math.max(0, Math.min(FRAME_HEIGHT - 1, Math.floor(y)))
    for (let i = this.layers.length - 1; i >= 0; i -= 1) {
      const layer = this.layers[i]
      if (!layer.visible || layer.kind !== 'draw') continue
      const canvas = layer.id === this.activeLayerId ? this.current : this.cache.get(this.cacheKey(layer))
      if (!canvas) continue
      const ctx = canvas.getContext('2d')
      if (!ctx) continue
      const data = ctx.getImageData(px, py, 1, 1).data
      if (data[3] < 24) continue
      return `#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`
    }
    return null
  }

  showLasso(points: Point[]): void {
    this.previewActive = points.length > 0
    this.previewCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    if (points.length > 1) {
      this.previewCtx.save()
      this.previewCtx.strokeStyle = '#ff8a3d'
      this.previewCtx.lineWidth = 3
      this.previewCtx.setLineDash([10, 8])
      this.previewCtx.beginPath()
      this.previewCtx.moveTo(points[0].x, points[0].y)
      for (const point of points) this.previewCtx.lineTo(point.x, point.y)
      this.previewCtx.stroke()
      this.previewCtx.restore()
    }
    this.composite()
  }

  finishLasso(points: Point[]): void {
    this.cancelPreview()
    if (!this.canDraw() || points.length < 8) return
    this.gestureBefore = this.snapshot()
    this.selCtx.save()
    this.selCtx.setTransform(1, 0, 0, 1, 0, 0)
    this.selCtx.globalAlpha = 1
    this.selCtx.globalCompositeOperation = 'source-over'
    this.selCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.selCtx.drawImage(this.current, 0, 0)
    this.selCtx.globalCompositeOperation = 'destination-in'
    trace(this.selCtx, points)
    this.selCtx.fill()
    this.selCtx.restore()
    this.ctx.save()
    this.ctx.globalCompositeOperation = 'destination-out'
    trace(this.ctx, points)
    this.ctx.fill()
    this.ctx.restore()
    this.floating = true
    this.composite()
    this.emit()
  }

  moveFloating(dx: number, dy: number): void {
    if (!this.floating || (dx === 0 && dy === 0)) return
    this.shiftCtx.setTransform(1, 0, 0, 1, 0, 0)
    this.shiftCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.shiftCtx.drawImage(this.sel, dx, dy)
    this.selCtx.setTransform(1, 0, 0, 1, 0, 0)
    this.selCtx.globalCompositeOperation = 'source-over'
    this.selCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.selCtx.drawImage(this.shift, 0, 0)
    this.composite()
  }

  flipFloating(): void {
    if (!this.floating) return
    const bounds = contentBounds(this.selCtx)
    this.shiftCtx.setTransform(1, 0, 0, 1, 0, 0)
    this.shiftCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    if (bounds) {
      this.shiftCtx.save()
      this.shiftCtx.translate(bounds.x + bounds.w, 0)
      this.shiftCtx.scale(-1, 1)
      this.shiftCtx.drawImage(this.sel, 0, 0)
      this.shiftCtx.restore()
    }
    this.selCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.selCtx.drawImage(this.shift, 0, 0)
    this.composite()
  }

  duplicateFloating(): void {
    if (!this.floating || !this.canDraw()) return
    this.ctx.save()
    this.ctx.globalCompositeOperation = 'source-over'
    this.ctx.drawImage(this.sel, 0, 0)
    this.ctx.restore()
    this.moveFloating(28, 28)
  }

  deleteFloating(): void {
    if (!this.floating || !this.gestureBefore) return
    const before = this.gestureBefore
    this.floating = false
    this.gestureBefore = null
    this.selCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    void this.enqueue(() => this.commitHistory(before))
  }

  async bakeFloating(): Promise<void> {
    if (!this.floating || !this.gestureBefore) return
    const before = this.gestureBefore
    this.ctx.save()
    this.ctx.globalCompositeOperation = 'source-over'
    this.ctx.drawImage(this.sel, 0, 0)
    this.ctx.restore()
    this.selCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.floating = false
    this.gestureBefore = null
    await this.commitHistory(before)
  }

  async cancelFloating(): Promise<void> {
    if (!this.floating || !this.gestureBefore) return
    const before = this.gestureBefore
    this.floating = false
    this.gestureBefore = null
    this.selCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    await this.applySnapshot(before)
  }

  async selectionBlob(): Promise<Blob | null> {
    if (!this.floating) return null
    const bounds = contentBounds(this.selCtx)
    if (!bounds) return null
    const crop = document.createElement('canvas')
    crop.width = Math.max(1, bounds.w)
    crop.height = Math.max(1, bounds.h)
    const ctx = must2d(crop)
    ctx.drawImage(this.sel, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h)
    return canvasToBlob(crop, 'image/png')
  }

  async stampAt(blob: Blob, x: number, y: number): Promise<void> {
    if (!this.canDraw()) return
    const before = this.snapshot()
    const image = await decodeImage(blob)
    const size = sourceSize(image)
    this.ctx.drawImage(image, x - size.w / 2, y - size.h / 2)
    releaseImage(image)
    this.isEmpty = false
    this.composite()
    this.rememberThumb()
    await this.commitHistory(before)
  }

  arm(): void {
    this.armed = this.snapshot()
  }

  commitArmed(): void {
    const before = this.armed
    this.armed = null
    if (!before) return
    void this.enqueue(() => this.commitHistory(before))
  }

  undo(): void {
    void this.enqueue(async () => {
      if (this.floating) {
        await this.cancelFloating()
        return
      }
      const entry = this.past.pop()
      if (!entry) return
      this.future.push(entry)
      await this.applySnapshot(entry.before)
    })
  }

  redo(): void {
    void this.enqueue(async () => {
      await this.bakeFloating()
      const entry = this.future.pop()
      if (!entry) return
      this.past.push(entry)
      await this.applySnapshot(entry.after)
    })
  }

  clearFrame(): void {
    const layer = this.active()
    if (!layer || layer.locked) return
    const before = this.snapshot()
    if (layer.kind === 'text') {
      this.writeText(layer, [])
      this.selectedTextId = null
    } else {
      this.clearCurrent()
      this.isEmpty = true
    }
    this.composite()
    this.rememberThumb()
    void this.enqueue(() => this.commitHistory(before))
  }

  setActiveLayer(id: string): Promise<void> {
    return this.enqueue(async () => {
      if (id === this.activeLayerId || !this.layers.some((layer) => layer.id === id)) return
      await this.bakeFloating()
      await this.persistActive()
      this.activeLayerId = id
      this.selectedTextId = null
      await this.loadActive()
    })
  }

  updateLayer(id: string, patch: Partial<LayerRecord>, record = true): Promise<void> {
    return this.enqueue(async () => {
      const layer = this.layers.find((item) => item.id === id)
      if (!layer) return
      const before = record || patch.hold !== undefined ? this.snapshot() : null
      if (patch.hold !== undefined && patch.hold !== layer.hold) await this.applyHold(layer, patch.hold)
      if (patch.name !== undefined) layer.name = patch.name.slice(0, 32)
      if (patch.visible !== undefined) layer.visible = patch.visible
      if (patch.locked !== undefined) layer.locked = patch.locked
      if (patch.opacity !== undefined) layer.opacity = Math.max(0.05, Math.min(1, patch.opacity))
      await this.warmCaches()
      this.composite()
      this.rememberThumb()
      if (before && (record || patch.hold !== undefined)) await this.commitHistory(before)
      else this.emit()
    })
  }

  addLayer(kind: 'draw' | 'text'): Promise<string | null> {
    return this.changeString(async () => {
      if (this.layers.length >= MAX_LAYERS) return null
      const before = this.snapshot()
      const id = uid(kind === 'text' ? 'text' : 'layer')
      const layer: LayerRecord = {
        id,
        name: kind === 'text' ? 'Lettering' : `Layer ${this.layers.length + 1}`,
        kind,
        visible: true,
        locked: false,
        hold: false,
        opacity: 1,
      }
      this.layers.push(layer)
      if (kind === 'draw') {
        const blank = await this.blankBlob()
        for (const frame of this.frames) frame.draw[id] = blank
      }
      this.activeLayerId = id
      await this.loadActive()
      await this.commitHistory(before)
      return id
    })
  }

  duplicateLayer(id: string): Promise<void> {
    return this.enqueue(async () => {
      if (this.layers.length >= MAX_LAYERS) return
      const source = this.layers.find((layer) => layer.id === id)
      if (!source) return
      await this.persistActive()
      const before = this.snapshot()
      const copyId = uid('layer')
      const copy: LayerRecord = { ...source, id: copyId, name: `${source.name} copy`.slice(0, 32) }
      const at = this.layers.findIndex((layer) => layer.id === id)
      this.layers.splice(at + 1, 0, copy)
      if (source.kind === 'draw') {
        if (source.hold) this.heldDraw[copyId] = this.heldDraw[source.id] || (await this.blankBlob())
        else {
          for (const frame of this.frames) frame.draw[copyId] = frame.draw[source.id] || (await this.blankBlob())
        }
      } else if (source.hold) {
        this.heldText[copyId] = (this.heldText[source.id] || []).map((item) => ({ ...item, id: uid('txt'), x: item.x + 16, y: item.y + 16 }))
      } else {
        for (const frame of this.frames) {
          frame.text[copyId] = (frame.text[source.id] || []).map((item) => ({ ...item, id: uid('txt'), x: item.x + 16, y: item.y + 16 }))
        }
      }
      this.activeLayerId = copyId
      await this.loadActive()
      await this.commitHistory(before)
    })
  }

  deleteLayer(id: string): Promise<void> {
    return this.enqueue(async () => {
      if (this.layers.length <= 1) return
      const before = this.snapshot()
      this.layers = this.layers.filter((layer) => layer.id !== id)
      delete this.heldDraw[id]
      delete this.heldText[id]
      for (const frame of this.frames) {
        delete frame.draw[id]
        delete frame.text[id]
      }
      if (this.activeLayerId === id) this.activeLayerId = this.layers[this.layers.length - 1].id
      await this.loadActive()
      await this.commitHistory(before)
    })
  }

  moveLayer(from: number, to: number): Promise<void> {
    return this.enqueue(async () => {
      if (from === to || from < 0 || to < 0 || from >= this.layers.length || to >= this.layers.length) return
      const before = this.snapshot()
      const [layer] = this.layers.splice(from, 1)
      this.layers.splice(to, 0, layer)
      this.composite()
      this.rememberThumb()
      await this.commitHistory(before)
    })
  }

  addFrame(): Promise<number> {
    return this.changeNumber(async () => {
      await this.bakeFloating()
      await this.persistActive()
      const before = this.snapshot()
      const blank = await this.blankBlob()
      const frame: FrameRecord = { id: uid('frame'), hold: 1, draw: {}, text: {}, guide: null }
      for (const layer of this.layers) {
        if (layer.hold) continue
        if (layer.kind === 'draw') frame.draw[layer.id] = blank
        else frame.text[layer.id] = []
      }
      const at = this.index + 1
      this.frames.splice(at, 0, frame)
      this.index = at
      await this.loadActive()
      await this.commitHistory(before)
      return at
    })
  }

  duplicateFrame(): Promise<number> {
    return this.changeNumber(async () => {
      await this.bakeFloating()
      await this.persistActive()
      const before = this.snapshot()
      const source = this.frames[this.index]
      const frame: FrameRecord = { id: uid('frame'), hold: 1, draw: {}, text: {}, guide: null }
      for (const layer of this.layers) {
        if (layer.hold) continue
        if (layer.kind === 'draw') frame.draw[layer.id] = source.draw[layer.id] || (await this.blankBlob())
        else frame.text[layer.id] = (source.text[layer.id] || []).map((item) => ({ ...item, id: uid('txt') }))
      }
      const at = this.index + 1
      this.frames.splice(at, 0, frame)
      this.index = at
      await this.loadActive()
      await this.commitHistory(before)
      return at
    })
  }

  deleteFrame(): Promise<number> {
    return this.changeNumber(async () => {
      if (this.frames.length <= 1) return -1
      await this.bakeFloating()
      const before = this.snapshot()
      const deleted = this.index
      this.frames.splice(deleted, 1)
      this.index = Math.min(deleted, this.frames.length - 1)
      await this.loadActive()
      await this.commitHistory(before)
      return deleted
    })
  }

  select(index: number): Promise<void> {
    return this.scrubTo(index)
  }

  scrubTo(index: number): Promise<void> {
    return this.enqueue(async () => {
      if (index === this.index || index < 0 || index >= this.frames.length) return
      this.epoch += 1
      this.cancelPreview()
      await this.bakeFloating()
      await this.persistActive()
      this.index = index
      this.selectedTextId = null
      await this.loadActive()
    })
  }

  moveFrame(from: number, to: number): Promise<void> {
    return this.enqueue(async () => {
      if (from === to || from < 0 || to < 0 || from >= this.frames.length || to >= this.frames.length) return
      await this.persistActive()
      const before = this.snapshot()
      const currentId = this.frames[this.index].id
      const [frame] = this.frames.splice(from, 1)
      this.frames.splice(to, 0, frame)
      this.index = Math.max(0, this.frames.findIndex((item) => item.id === currentId))
      await this.refreshNeighbors()
      this.composite()
      await this.commitHistory(before)
    })
  }

  setHold(index: number, hold: number): Promise<void> {
    return this.enqueue(async () => {
      const frame = this.frames[index]
      if (!frame) return
      const next = Math.max(1, Math.min(96, Math.floor(hold) || 1))
      if (frame.hold === next) return
      const before = this.snapshot()
      frame.hold = next
      this.emit()
      await this.commitHistory(before)
    })
  }

  ensureTextLayer(): string {
    const active = this.active()
    if (active && active.kind === 'text') return active.id
    const existing = [...this.layers].reverse().find((layer) => layer.kind === 'text')
    if (existing) {
      this.activeLayerId = existing.id
      return existing.id
    }
    if (this.layers.length >= MAX_LAYERS) return this.layers[this.layers.length - 1].id
    const id = uid('text')
    this.layers.push({ id, name: 'Lettering', kind: 'text', visible: true, locked: false, hold: false, opacity: 1 })
    this.activeLayerId = id
    return id
  }

  addText(x: number, y: number, fill: string): Promise<string | null> {
    return this.changeString(async () => {
      const before = this.snapshot()
      const layerId = this.ensureTextLayer()
      const layer = this.layers.find((item) => item.id === layerId)
      if (!layer || layer.locked) return null
      const item: TextItem = {
        id: uid('txt'),
        text: 'Wow!',
        x: Math.max(8, x),
        y: Math.max(8, y),
        fontId: 'bangers',
        size: 140,
        fill,
        outline: '#1a1a1a',
        outlineWidth: 12,
        shadow: true,
        shadowColor: '#5a3a22',
        shadowOffset: 10,
      }
      const items = this.readText(layer)
      items.push(item)
      this.writeText(layer, items)
      this.selectedTextId = item.id
      this.composite()
      this.rememberThumb()
      await this.commitHistory(before)
      return item.id
    })
  }

  updateText(id: string, patch: Partial<TextItem>, record: boolean): Promise<void> {
    return this.enqueue(async () => {
      const found = this.findText(id)
      if (!found || found.layer.locked) return
      const before = record ? this.snapshot() : null
      const items = this.readText(found.layer).map((item) => (item.id === id ? { ...item, ...patch, id } : item))
      this.writeText(found.layer, items)
      this.selectedTextId = id
      this.composite()
      this.rememberThumb()
      if (before) await this.commitHistory(before)
      else this.emit()
    })
  }

  hitTextAt(x: number, y: number): string | null {
    for (let i = this.layers.length - 1; i >= 0; i -= 1) {
      const layer = this.layers[i]
      if (!layer.visible || layer.kind !== 'text') continue
      const items = this.readText(layer)
      for (let n = items.length - 1; n >= 0; n -= 1) {
        if (hitText(this.displayCtx, items[n], x, y)) return items[n].id
      }
    }
    return null
  }

  setGuide(frameIndex: number, guide: Blob | null): Promise<void> {
    return this.enqueue(async () => {
      const frame = this.frames[frameIndex]
      if (!frame) return
      frame.guide = guide
      if (frameIndex === this.index) {
        await this.loadGuide()
        this.composite()
      }
      this.emit()
    })
  }

  async flush(): Promise<void> {
    await this.enqueue(async () => {
      await this.bakeFloating()
      await this.persistActive()
    })
  }

  async flattenFrame(index: number): Promise<Blob> {
    await this.flush()
    return this.raster(index)
  }

  rasterFrame(index: number): Promise<Blob> {
    return this.raster(index)
  }

  private async raster(index: number): Promise<Blob> {
    const frame = this.frames[index]
    const ctx = this.flattenCtx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    if (!frame) return canvasToBlob(this.flatten, 'image/jpeg', 0.92)
    for (const layer of this.layers) {
      if (!layer.visible) continue
      ctx.globalAlpha = layer.opacity
      if (layer.kind === 'draw') {
        const blob = layer.hold ? this.heldDraw[layer.id] : frame.draw[layer.id]
        if (!blob || blob.size === 0) continue
        const image = await decodeImage(blob)
        ctx.drawImage(image, 0, 0)
        releaseImage(image)
      } else {
        const items = layer.hold ? this.heldText[layer.id] || [] : frame.text[layer.id] || []
        for (const item of items) drawTextItem(ctx, item)
      }
    }
    return canvasToBlob(this.flatten, 'image/jpeg', 0.92)
  }

  composite(): void {
    if (this.suspend) return
    this.paintStack(this.displayCtx, this.index, true)
  }

  showBitmap(bitmap: CanvasImageSource): void {
    const ctx = this.displayCtx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    ctx.drawImage(bitmap, 0, 0)
  }

  private async changeNumber(task: () => Promise<number>): Promise<number> {
    let result = -1
    await this.enqueue(async () => {
      this.epoch += 1
      this.cancelPreview()
      result = await task()
    })
    return result
  }

  private async changeString(task: () => Promise<string | null>): Promise<string | null> {
    let result: string | null = null
    await this.enqueue(async () => {
      this.epoch += 1
      result = await task()
    })
    return result
  }

  private async loadActive(): Promise<void> {
    this.cache.clear()
    await this.warmCaches()
    const layer = this.active()
    this.clearCurrent()
    if (layer && layer.kind === 'draw') {
      const blob = this.readPixels(layer)
      if (blob && blob.size > 0) {
        const image = await decodeImage(blob)
        this.ctx.drawImage(image, 0, 0)
        releaseImage(image)
      }
    }
    this.isEmpty = this.scanEmpty()
    await this.refreshNeighbors()
    this.composite()
    this.rememberThumb()
    this.emit()
  }

  private async warmCaches(): Promise<void> {
    const frame = this.frames[this.index]
    if (!frame) return
    for (const layer of this.layers) {
      if (layer.kind !== 'draw' || layer.id === this.activeLayerId) continue
      const canvas = this.ensureCache(this.cacheKey(layer))
      const ctx = must2d(canvas)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
      const blob = this.readPixels(layer)
      if (!blob || blob.size === 0) continue
      const image = await decodeImage(blob)
      ctx.drawImage(image, 0, 0)
      releaseImage(image)
    }
  }

  private async persistActive(): Promise<void> {
    const layer = this.active()
    if (!layer || layer.kind !== 'draw') return
    const blob = await this.cloneCanvas(this.current)
    this.writePixels(layer, blob)
    const canvas = this.ensureCache(this.cacheKey(layer))
    const ctx = must2d(canvas)
    ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    ctx.drawImage(this.current, 0, 0)
  }

  private async commitHistory(before: Snapshot): Promise<void> {
    await this.persistActive()
    const after = this.snapshot()
    this.past.push({ before, after })
    if (this.past.length > MAX_HISTORY) this.past.shift()
    this.future = []
    this.rememberThumb()
    this.emit()
  }

  private async applySnapshot(snap: Snapshot): Promise<void> {
    this.layers = copyLayers(snap.layers)
    this.frames = snap.frames.map((frame) => ({
      id: frame.id,
      hold: frame.hold,
      guide: frame.guide,
      draw: { ...frame.draw },
      text: copyText(frame.text),
    }))
    this.heldDraw = { ...snap.heldDraw }
    this.heldText = copyText(snap.heldText)
    this.index = Math.max(0, Math.min(snap.index, this.frames.length - 1))
    this.activeLayerId = snap.activeLayerId
    this.selectedTextId = snap.selectedTextId
    this.floating = false
    this.gestureBefore = null
    this.selCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.cache.clear()
    await this.loadActive()
  }

  private snapshot(): Snapshot {
    return {
      layers: copyLayers(this.layers),
      frames: this.frames.map((frame) => ({
        id: frame.id,
        hold: frame.hold,
        guide: frame.guide,
        draw: { ...frame.draw },
        text: copyText(frame.text),
      })),
      heldDraw: { ...this.heldDraw },
      heldText: copyText(this.heldText),
      index: this.index,
      activeLayerId: this.activeLayerId,
      selectedTextId: this.selectedTextId,
    }
  }

  private async applyHold(layer: LayerRecord, hold: boolean): Promise<void> {
    await this.persistActive()
    if (hold) {
      if (layer.kind === 'draw') this.heldDraw[layer.id] = this.frames[this.index].draw[layer.id] || (await this.blankBlob())
      else this.heldText[layer.id] = (this.frames[this.index].text[layer.id] || []).map((item) => ({ ...item }))
    } else if (layer.kind === 'draw') {
      const blob = this.heldDraw[layer.id] || (await this.blankBlob())
      for (const frame of this.frames) frame.draw[layer.id] = blob
    } else {
      const items = this.heldText[layer.id] || []
      for (const frame of this.frames) frame.text[layer.id] = items.map((item) => ({ ...item }))
    }
    layer.hold = hold
    if (layer.id === this.activeLayerId) await this.loadActive()
  }

  private active(): LayerRecord | undefined {
    return this.layers.find((layer) => layer.id === this.activeLayerId)
  }

  private readPixels(layer: LayerRecord): Blob | undefined {
    if (layer.hold) return this.heldDraw[layer.id]
    return this.frames[this.index]?.draw[layer.id]
  }

  private writePixels(layer: LayerRecord, blob: Blob): void {
    if (layer.hold) this.heldDraw[layer.id] = blob
    else if (this.frames[this.index]) this.frames[this.index].draw[layer.id] = blob
  }

  private readText(layer: LayerRecord): TextItem[] {
    if (layer.hold) return (this.heldText[layer.id] || []).map((item) => ({ ...item }))
    return (this.frames[this.index]?.text[layer.id] || []).map((item) => ({ ...item }))
  }

  private writeText(layer: LayerRecord, items: TextItem[]): void {
    if (layer.hold) this.heldText[layer.id] = items.map((item) => ({ ...item }))
    else if (this.frames[this.index]) this.frames[this.index].text[layer.id] = items.map((item) => ({ ...item }))
  }

  private findText(id: string): { layer: LayerRecord; item: TextItem } | null {
    for (const layer of this.layers) {
      if (layer.kind !== 'text') continue
      const item = this.readText(layer).find((entry) => entry.id === id)
      if (item) return { layer, item }
    }
    return null
  }

  private cacheKey(layer: LayerRecord): string {
    if (layer.hold) return `held:${layer.id}`
    return `${this.frames[this.index]?.id || 'frame'}:${layer.id}`
  }

  private ensureCache(key: string): HTMLCanvasElement {
    let canvas = this.cache.get(key)
    if (!canvas) {
      canvas = makeCanvas()
      this.cache.set(key, canvas)
    }
    return canvas
  }

  private paintStack(ctx: CanvasRenderingContext2D, frameIndex: number, onion: boolean): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    if (onion && frameIndex === this.index) {
      if (this.onion.prev && this.ghostPrevReady) {
        ctx.globalAlpha = this.onion.opacity
        ctx.drawImage(this.ghostPrev, 0, 0)
      }
      if (this.onion.next && this.ghostNextReady) {
        ctx.globalAlpha = Math.min(1, this.onion.opacity * 0.9)
        ctx.drawImage(this.ghostNext, 0, 0)
      }
      ctx.globalAlpha = 1
      if (this.hasGuide) {
        ctx.globalAlpha = 0.5
        ctx.drawImage(this.guideCanvas, 0, 0)
        ctx.globalAlpha = 1
      }
    }
    const frame = this.frames[frameIndex]
    for (const layer of this.layers) {
      if (!layer.visible) continue
      ctx.globalAlpha = layer.opacity
      if (layer.kind === 'draw') {
        if (frameIndex === this.index && layer.id === this.activeLayerId) ctx.drawImage(this.current, 0, 0)
        else {
          const cached = this.cache.get(layer.hold ? `held:${layer.id}` : `${frame?.id}:${layer.id}`)
          if (cached) ctx.drawImage(cached, 0, 0)
        }
      } else {
        const items = layer.hold ? this.heldText[layer.id] || [] : frame?.text[layer.id] || []
        for (const item of items) drawTextItem(ctx, item)
      }
    }
    ctx.globalAlpha = 1
    if (frameIndex === this.index && this.floating) ctx.drawImage(this.sel, 0, 0)
    if (frameIndex === this.index && this.previewActive) ctx.drawImage(this.preview, 0, 0)
    if (frameIndex === this.index && this.selectedTextId) {
      const item = this.selectedText()
      if (item) {
        const box = textBox(ctx, item)
        ctx.save()
        ctx.strokeStyle = '#ff8a3d'
        ctx.lineWidth = 3
        ctx.strokeRect(box.x - 6, box.y - 6, box.w + 12, box.h + 12)
        ctx.restore()
      }
    }
  }

  private async refreshNeighbors(): Promise<void> {
    this.ghostPrevReady = await this.paintNeighbor(this.ghostPrevCtx, this.index - 1, 'rgba(210, 36, 48, 0.78)')
    this.ghostNextReady = await this.paintNeighbor(this.ghostNextCtx, this.index + 1, 'rgba(28, 92, 230, 0.75)')
    await this.loadGuide()
  }

  private async paintNeighbor(ctx: CanvasRenderingContext2D, frameIndex: number, tint: string): Promise<boolean> {
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    const frame = this.frames[frameIndex]
    if (!frame) {
      ctx.restore()
      return false
    }
    let any = false
    for (const layer of this.layers) {
      if (!layer.visible || layer.hold) continue
      ctx.globalAlpha = layer.opacity
      if (layer.kind === 'draw') {
        const blob = frame.draw[layer.id]
        if (!blob || blob.size === 0) continue
        const image = await decodeImage(blob)
        ctx.drawImage(image, 0, 0)
        releaseImage(image)
        any = true
      } else {
        const items = frame.text[layer.id] || []
        for (const item of items) drawTextItem(ctx, item)
        if (items.length) any = true
      }
    }
    if (!any) {
      ctx.restore()
      return false
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = tint
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    ctx.restore()
    return true
  }

  private async loadGuide(): Promise<void> {
    this.guideCtx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.hasGuide = false
    const guide = this.frames[this.index]?.guide
    if (!guide || guide.size === 0) return
    try {
      const image = await decodeImage(guide)
      this.guideCtx.drawImage(image, 0, 0)
      releaseImage(image)
      this.hasGuide = true
    } catch (error) {
      console.error(error)
    }
  }

  private async rebuildThumbs(): Promise<void> {
    for (let index = 0; index < this.frames.length; index += 1) {
      try {
        const blob = await this.raster(index)
        const image = await decodeImage(blob)
        this.thumbCtx.fillStyle = '#ffffff'
        this.thumbCtx.fillRect(0, 0, this.thumb.width, this.thumb.height)
        this.thumbCtx.drawImage(image, 0, 0, this.thumb.width, this.thumb.height)
        releaseImage(image)
        this.thumbs.set(this.frames[index].id, this.thumb.toDataURL('image/jpeg', 0.72))
      } catch (error) {
        console.error(error)
      }
    }
  }

  private clearCurrent(): void {
    this.ctx.save()
    this.ctx.setTransform(1, 0, 0, 1, 0, 0)
    this.ctx.globalAlpha = 1
    this.ctx.globalCompositeOperation = 'source-over'
    this.ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    this.ctx.restore()
  }

  private scanEmpty(): boolean {
    const frame = this.frames[this.index]
    if (!frame) return true
    for (const layer of this.layers) {
      if (!layer.visible) continue
      if (layer.kind === 'text') {
        const items = layer.hold ? this.heldText[layer.id] : frame.text[layer.id]
        if (items && items.length) return false
      }
    }
    const data = this.ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT).data
    for (let i = 3; i < data.length; i += 64) {
      if (data[i] > 12) return false
    }
    return true
  }

  private rememberThumb(): void {
    const frame = this.frames[this.index]
    if (!frame) return
    this.thumbCtx.fillStyle = '#ffffff'
    this.thumbCtx.fillRect(0, 0, this.thumb.width, this.thumb.height)
    this.paintStack(this.flattenCtx, this.index, false)
    this.thumbCtx.drawImage(this.flatten, 0, 0, this.thumb.width, this.thumb.height)
    this.thumbs.set(frame.id, this.thumb.toDataURL('image/jpeg', 0.72))
  }

  private async cloneCanvas(source: HTMLCanvasElement): Promise<Blob> {
    const copy = makeCanvas()
    must2d(copy).drawImage(source, 0, 0)
    return canvasToBlob(copy, 'image/png')
  }

  private async blankBlob(): Promise<Blob> {
    if (this.cachedBlank) return this.cachedBlank
    this.cachedBlank = await canvasToBlob(makeCanvas(), 'image/png')
    return this.cachedBlank
  }

  private emit(): void {
    this.listener?.()
  }
}

function must2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser could not open a drawing canvas.')
  return ctx
}

function trace(ctx: CanvasRenderingContext2D, points: Point[]): void {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (const point of points) ctx.lineTo(point.x, point.y)
  ctx.closePath()
}

function contentBounds(ctx: CanvasRenderingContext2D): { x: number; y: number; w: number; h: number } | null {
  const data = ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT).data
  let minX = FRAME_WIDTH
  let minY = FRAME_HEIGHT
  let maxX = -1
  let maxY = -1
  const step = 4
  for (let y = 0; y < FRAME_HEIGHT; y += step) {
    for (let x = 0; x < FRAME_WIDTH; x += step) {
      if (data[(y * FRAME_WIDTH + x) * 4 + 3] < 8) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return null
  return { x: minX, y: minY, w: Math.max(1, maxX - minX + step), h: Math.max(1, maxY - minY + step) }
}

function toHex(value: number): string {
  return value.toString(16).padStart(2, '0')
}
