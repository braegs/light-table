import { base64ToBlob, blobToBase64 } from './blob'
import { migrateProject, type DeskProject } from './migrate'
import type { Clip, CustomSound, Fps, FrameRecord, LayerRecord, OnionSettings, PlayMode, TextItem } from '../types'

export const PROJECT_FORMAT = 'light-table-project'

type FileFrameV1 = { id: string; pngBase64: string; guideBase64: string | null }
type FileFrameV2 = {
  id: string
  hold: number
  guideBase64: string | null
  draw: Record<string, string>
  text: Record<string, TextItem[]>
}
type FileSound = { id: string; name: string; mime: string; base64: string; durationSec: number }

const FPS: Fps[] = [6, 8, 12, 24]

export async function buildProjectFile(project: DeskProject): Promise<Blob> {
  const frames: FileFrameV2[] = []
  for (const frame of project.frames) {
    const draw: Record<string, string> = {}
    for (const key of Object.keys(frame.draw)) draw[key] = await blobToBase64(frame.draw[key])
    frames.push({
      id: frame.id,
      hold: frame.hold,
      guideBase64: frame.guide ? await blobToBase64(frame.guide) : null,
      draw,
      text: frame.text,
    })
  }
  const heldDraw: Record<string, string> = {}
  for (const key of Object.keys(project.heldDraw)) heldDraw[key] = await blobToBase64(project.heldDraw[key])
  const customSounds: FileSound[] = []
  for (const sound of project.customSounds) {
    customSounds.push({
      id: sound.id,
      name: sound.name,
      mime: sound.mime,
      base64: await blobToBase64(sound.blob),
      durationSec: sound.durationSec,
    })
  }
  const file = {
    format: PROJECT_FORMAT,
    version: 2 as const,
    name: project.name,
    fps: project.fps,
    playMode: project.playMode,
    onion: project.onion,
    currentIndex: project.currentIndex,
    activeLayerId: project.activeLayerId,
    layers: project.layers,
    heldDraw,
    heldText: project.heldText,
    frames,
    clips: project.clips,
    customSounds,
  }
  return new Blob([JSON.stringify(file)], { type: 'application/json' })
}

export async function readProjectFile(file: Blob): Promise<DeskProject> {
  const text = await file.text()
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error('That file is not a Light Table cartoon.')
  }
  if (parsed.format !== PROJECT_FORMAT) throw new Error('That file is not a Light Table cartoon.')
  const blank = new Blob([], { type: 'image/png' })
  if (parsed.version === 1) {
    const frames = ((parsed.frames as FileFrameV1[]) || []).map((frame) => ({
      id: String(frame.id),
      png: base64ToBlob(frame.pngBase64, 'image/png'),
      guide: frame.guideBase64 ? base64ToBlob(frame.guideBase64, 'image/png') : null,
    }))
    const project = migrateProject({ ...parsed, version: 1, frames, customSounds: soundsFrom(parsed.customSounds) }, blank)
    if (!project) throw new Error('That file is not a Light Table cartoon.')
    return project
  }
  if (parsed.version !== 2) throw new Error('That file is not a Light Table cartoon.')
  const frames = ((parsed.frames as FileFrameV2[]) || []).map((frame) => {
    const draw: Record<string, Blob> = {}
    for (const key of Object.keys(frame.draw || {})) draw[key] = base64ToBlob(frame.draw[key], 'image/png')
    return {
      id: String(frame.id),
      hold: Number(frame.hold) || 1,
      draw,
      text: frame.text || {},
      guide: frame.guideBase64 ? base64ToBlob(frame.guideBase64, 'image/png') : null,
    } satisfies FrameRecord
  })
  const heldDraw: Record<string, Blob> = {}
  const heldIn = (parsed.heldDraw || {}) as Record<string, string>
  for (const key of Object.keys(heldIn)) heldDraw[key] = base64ToBlob(heldIn[key], 'image/png')
  const project = migrateProject(
    {
      ...parsed,
      version: 2,
      frames,
      heldDraw,
      layers: parsed.layers as LayerRecord[],
      customSounds: soundsFrom(parsed.customSounds),
      onion: parsed.onion as OnionSettings,
      playMode: parsed.playMode as PlayMode,
      fps: FPS.includes(parsed.fps as Fps) ? parsed.fps : 12,
      clips: parsed.clips as Clip[],
    },
    blank,
  )
  if (!project) throw new Error('That file is not a Light Table cartoon.')
  return project
}

function soundsFrom(value: unknown): CustomSound[] {
  if (!Array.isArray(value)) return []
  return (value as FileSound[]).map((sound) => ({
    id: String(sound.id),
    name: String(sound.name || 'My sound'),
    mime: String(sound.mime || 'audio/mpeg'),
    blob: base64ToBlob(sound.base64, sound.mime || 'application/octet-stream'),
    durationSec: Number(sound.durationSec) || 1,
  }))
}
