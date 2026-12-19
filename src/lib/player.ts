import { decodeImage, releaseImage } from './blob'
import type { AudioEngine } from './audioEngine'
import type { FrameStore } from './frameStore'
import type { Clip } from '../types'

export type PlayController = {
  stop: () => void
  done: Promise<void>
}

export function playCartoon(options: {
  store: FrameStore
  audio: AudioEngine
  from: number
  to: number
  fps: number
  clips: Clip[]
  durationSec: number
  sourceFor: (outputIndex: number) => number
  onFrame: (outputIndex: number, sourceIndex: number) => void
}): PlayController {
  const { store, audio, from, to, fps, clips, durationSec, sourceFor, onFrame } = options
  let stopped = false
  let raf = 0
  let stopAudio = () => {}
  const bitmaps = new Map<number, CanvasImageSource>()
  const decoding = new Map<number, Promise<void>>()

  const decode = (outputIndex: number) => {
    const source = sourceFor(outputIndex)
    if (outputIndex < from || outputIndex > to || bitmaps.has(source) || decoding.has(source)) return
    const job = store
      .rasterFrame(source)
      .then((blob) => decodeImage(blob))
      .then((image) => {
        bitmaps.set(source, image)
      })
      .catch((error: unknown) => {
        console.error(error)
      })
      .finally(() => {
        decoding.delete(source)
      })
    decoding.set(source, job)
  }

  const done = (async () => {
    await audio.resume()
    store.suspend = true
    decode(from)
    if (from + 1 <= to) decode(from + 1)
    await decoding.get(sourceFor(from))
    if (stopped) return
    const playback = audio.playClips(clips, fps, from, to, durationSec)
    stopAudio = playback.stop
    const start = playback.startAt
    const visualEnd = (to - from + 1) / fps

    await new Promise<void>((resolve) => {
      const tick = () => {
        if (stopped) {
          resolve()
          return
        }
        const elapsed = audio.clock() - start
        if (elapsed < 0) {
          const first = bitmaps.get(sourceFor(from))
          if (first) store.showBitmap(first)
          onFrame(from, sourceFor(from))
          raf = requestAnimationFrame(tick)
          return
        }
        if (elapsed >= durationSec) {
          const last = bitmaps.get(sourceFor(to))
          if (last) store.showBitmap(last)
          onFrame(to, sourceFor(to))
          resolve()
          return
        }
        const local = Math.max(0, elapsed)
        const output = local >= visualEnd ? to : Math.min(to, from + Math.floor(local * fps))
        decode(output + 1)
        const bitmap = bitmaps.get(sourceFor(output))
        if (bitmap) {
          store.showBitmap(bitmap)
          onFrame(output, sourceFor(output))
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    })
  })()
    .catch((error: unknown) => {
      console.error(error)
    })
    .finally(() => {
      cancelAnimationFrame(raf)
      stopAudio()
      for (const bitmap of bitmaps.values()) releaseImage(bitmap)
      bitmaps.clear()
      store.suspend = false
      store.composite()
    })

  return {
    done,
    stop: () => {
      stopped = true
      cancelAnimationFrame(raf)
      stopAudio()
    },
  }
}
