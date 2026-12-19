export type ToolName =
  | 'pencil'
  | 'marker'
  | 'eraser'
  | 'fill'
  | 'eyedropper'
  | 'line'
  | 'circle'
  | 'rect'
  | 'lasso'
  | 'hand'
  | 'text'

export type TrackName = 'sfx' | 'music'

export type Fps = 6 | 8 | 12 | 24

export type PlayMode = 'upto' | 'all'

export type OnionSettings = {
  prev: boolean
  next: boolean
  opacity: number
}

export type LayerKind = 'draw' | 'text'

export type LayerRecord = {
  id: string
  name: string
  kind: LayerKind
  visible: boolean
  locked: boolean
  /** Draw this layer the same on every frame. */
  hold: boolean
  opacity: number
}

export type TextItem = {
  id: string
  text: string
  x: number
  y: number
  fontId: string
  size: number
  fill: string
  outline: string
  outlineWidth: number
  shadow: boolean
  shadowColor: string
  shadowOffset: number
}

export type Clip = {
  id: string
  soundId: string
  name: string
  track: TrackName
  /** Source frame this sound sticks to. */
  frameId: string
  /** Play frames after the start of that frame's hold. */
  offset: number
  /** Expanded timeline index. Kept in step with frameId + offset. */
  startFrame: number
  durationSec: number
  volume: number
}

export type CustomSound = {
  id: string
  name: string
  mime: string
  blob: Blob
  durationSec: number
}

export type FrameRecord = {
  id: string
  /** How many play-frames this drawing stays on screen. */
  hold: number
  /** Non-held drawing layers, keyed by layer id. */
  draw: Record<string, Blob>
  /** Non-held text layers, keyed by layer id. */
  text: Record<string, TextItem[]>
  /**
   * Optional Phase 2 tracing guide. Never burned into the exported cartoon.
   */
  guide: Blob | null
}

export type Stamp = {
  id: string
  name: string
  png: Blob
  thumb: string
  createdAt: number
}
