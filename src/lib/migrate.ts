import type { Clip, CustomSound, Fps, FrameRecord, LayerRecord, OnionSettings, PlayMode, TextItem } from '../types'

export const MID_ID = 'layer-midground'
export const BG_ID = 'layer-background'
export const FG_ID = 'layer-foreground'

export type DeskProject = {
  version: 2
  name: string
  fps: Fps
  playMode: PlayMode
  onion: OnionSettings
  currentIndex: number
  layers: LayerRecord[]
  activeLayerId: string
  heldDraw: Record<string, Blob>
  heldText: Record<string, TextItem[]>
  frames: FrameRecord[]
  clips: Clip[]
  customSounds: CustomSound[]
  savedAt: number
}

type V1Frame = { id?: string; png?: Blob; guide?: Blob | null }
type V1Clip = {
  id?: string
  soundId?: string
  name?: string
  track?: string
  startFrame?: number
  frameId?: string
  offset?: number
  durationSec?: number
  volume?: number
}

const FPS: Fps[] = [6, 8, 12, 24]

export function defaultLayers(): LayerRecord[] {
  return [
    { id: BG_ID, name: 'Background', kind: 'draw', visible: true, locked: false, hold: true, opacity: 1 },
    { id: MID_ID, name: 'Midground', kind: 'draw', visible: true, locked: false, hold: false, opacity: 1 },
    { id: FG_ID, name: 'Foreground', kind: 'draw', visible: true, locked: false, hold: false, opacity: 1 },
  ]
}

export function defaultOnion(): OnionSettings {
  return { prev: true, next: false, opacity: 0.4 }
}

function asFps(value: unknown): Fps {
  return FPS.includes(value as Fps) ? (value as Fps) : 12
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Turn a v1 single-drawing save, or a v2 save, into the v2 desk. v1 ink lands on Midground. */
export function migrateProject(raw: unknown, blank: Blob): DeskProject | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const frames = value.frames
  if (!Array.isArray(frames) || frames.length === 0) return null
  if (value.version === 2 && frames[0] && typeof frames[0] === 'object' && 'draw' in (frames[0] as object)) {
    return normalizeV2(value, blank)
  }
  if (frames[0] && typeof frames[0] === 'object' && 'png' in (frames[0] as object)) {
    return fromV1(value, blank)
  }
  return null
}

function fromV1(value: Record<string, unknown>, blank: Blob): DeskProject {
  const layers = defaultLayers()
  const v1Frames = value.frames as V1Frame[]
  const frames: FrameRecord[] = v1Frames.map((frame) => ({
    id: String(frame.id || uid('frame')),
    hold: 1,
    draw: { [MID_ID]: frame.png || blank },
    text: {},
    guide: frame.guide || null,
  }))
  return {
    version: 2,
    name: String(value.name || 'My Cartoon'),
    fps: asFps(value.fps),
    playMode: value.playMode === 'all' ? 'all' : 'upto',
    onion: normalizeOnion(value.onion),
    currentIndex: clamp(Number(value.currentIndex) || 0, 0, frames.length - 1),
    layers,
    activeLayerId: MID_ID,
    heldDraw: { [BG_ID]: blank },
    heldText: {},
    frames,
    clips: normalizeClips(value.clips, frames),
    customSounds: Array.isArray(value.customSounds) ? (value.customSounds as CustomSound[]) : [],
    savedAt: Number(value.savedAt) || Date.now(),
  }
}

function normalizeV2(value: Record<string, unknown>, blank: Blob): DeskProject {
  const layersIn = Array.isArray(value.layers) ? (value.layers as LayerRecord[]) : defaultLayers()
  const layers = layersIn
    .filter((layer) => layer && layer.id && (layer.kind === 'draw' || layer.kind === 'text'))
    .slice(0, 8)
    .map((layer) => ({
      id: String(layer.id),
      name: String(layer.name || 'Layer').slice(0, 32),
      kind: layer.kind,
      visible: layer.visible !== false,
      locked: !!layer.locked,
      hold: !!layer.hold,
      opacity: clamp(Number(layer.opacity), 0.05, 1) || 1,
    }))
  if (layers.length === 0) layers.push(...defaultLayers())
  const framesIn = value.frames as FrameRecord[]
  const frames: FrameRecord[] = framesIn.map((frame) => ({
    id: String(frame.id || uid('frame')),
    hold: clamp(Math.floor(Number(frame.hold) || 1), 1, 96),
    draw: frame.draw && typeof frame.draw === 'object' ? { ...frame.draw } : {},
    text: frame.text && typeof frame.text === 'object' ? cloneTextMap(frame.text) : {},
    guide: frame.guide || null,
  }))
  const active = layers.some((layer) => layer.id === value.activeLayerId) ? String(value.activeLayerId) : layers[Math.min(1, layers.length - 1)].id
  return {
    version: 2,
    name: String(value.name || 'My Cartoon'),
    fps: asFps(value.fps),
    playMode: value.playMode === 'all' ? 'all' : 'upto',
    onion: normalizeOnion(value.onion),
    currentIndex: clamp(Number(value.currentIndex) || 0, 0, frames.length - 1),
    layers,
    activeLayerId: active,
    heldDraw: value.heldDraw && typeof value.heldDraw === 'object' ? { ...(value.heldDraw as Record<string, Blob>) } : { [BG_ID]: blank },
    heldText: value.heldText && typeof value.heldText === 'object' ? cloneTextMap(value.heldText as Record<string, TextItem[]>) : {},
    frames,
    clips: normalizeClips(value.clips, frames),
    customSounds: Array.isArray(value.customSounds) ? (value.customSounds as CustomSound[]) : [],
    savedAt: Number(value.savedAt) || Date.now(),
  }
}

function normalizeOnion(value: unknown): OnionSettings {
  const onion = (value || {}) as Partial<OnionSettings>
  return {
    prev: onion.prev !== false,
    next: !!onion.next,
    opacity: clamp(Number(onion.opacity) || 0.4, 0.05, 0.85),
  }
}

function normalizeClips(value: unknown, frames: FrameRecord[]): Clip[] {
  if (!Array.isArray(value)) return []
  return (value as V1Clip[])
    .filter((clip) => clip && (clip.track === 'sfx' || clip.track === 'music') && clip.soundId)
    .map((clip) => {
      let frameIndex = frames.findIndex((frame) => frame.id === clip.frameId)
      if (frameIndex < 0) frameIndex = clamp(Math.floor(Number(clip.startFrame) || 0), 0, frames.length - 1)
      const frame = frames[frameIndex]
      const offset = clamp(Math.floor(Number(clip.offset) || 0), 0, Math.max(0, frame.hold - 1))
      return {
        id: String(clip.id || uid('clip')),
        soundId: String(clip.soundId),
        name: String(clip.name || 'Sound'),
        track: clip.track as 'sfx' | 'music',
        frameId: frame.id,
        offset,
        startFrame: 0,
        durationSec: Math.max(0.05, Number(clip.durationSec) || 1),
        volume: clamp(Number(clip.volume) || 0.8, 0, 1),
      }
    })
}

function cloneTextMap(map: Record<string, TextItem[]>): Record<string, TextItem[]> {
  const next: Record<string, TextItem[]> = {}
  for (const key of Object.keys(map)) {
    const items = map[key]
    next[key] = Array.isArray(items) ? items.map((item) => ({ ...item })) : []
  }
  return next
}
