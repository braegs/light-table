import { useEffect, useMemo, useRef, useState, type FocusEvent, type MouseEvent } from 'react'
import { LayersPanel } from './components/LayersPanel'
import { Stage } from './components/Stage'
import { Timeline, type TimelineClip } from './components/Timeline'
import { Toolbar } from './components/Toolbar'
import { tip } from './components/tip'
import { loadCartoonFonts } from './fonts'
import { AudioEngine } from './lib/audioEngine'
import { canvasPoint, type Point } from './lib/draw'
import { decodeImage, downloadBlob, releaseImage, safeFilename } from './lib/blob'
import { clipToExport, requestMp4 } from './lib/exportVideo'
import { FrameStore, uid } from './lib/frameStore'
import { clearAutosave, loadAutosave, writeAutosave } from './lib/idb'
import { migrateProject, type DeskProject } from './lib/migrate'
import { playCartoon, type PlayController } from './lib/player'
import { buildProjectFile, readProjectFile } from './lib/projectFile'
import { extensionForMime, microphoneAvailable, startRecording, type LiveRecording } from './lib/recorder'
import { deleteStamp, listStamps, saveStamp } from './lib/stamps'
import { holdFrameCount, outputLength, outputStart, placeClip, projectDuration, sourceAtOutput } from './lib/timeline'
import { BUILTIN_SOUNDS, SOUND_CREDIT, builtinById } from './sounds'
import type { Clip, CustomSound, Fps, OnionSettings, PlayMode, Stamp, ToolName, TrackName } from './types'
import { MAX_FRAMES } from './layout'

type ExportState = {
  phase: string
  url?: string
  filename?: string
  accel?: 'gpu' | 'cpu'
  encoder?: string
}

type TipState = {
  title: string
  hint: string
  shortcut: string
  left: number
  top: number
  above: boolean
}

const SHORTCUTS: { keys: string; text: string }[] = [
  { keys: 'B M E G', text: 'Pencil, marker, eraser, fill' },
  { keys: 'I Q H T', text: 'Pick color, lasso, hand, text' },
  { keys: 'L O R', text: 'Line, circle, box' },
  { keys: 'A or Space', text: 'Play and stop' },
  { keys: 'Ctrl+Z / Ctrl+Y', text: 'Undo and redo' },
  { keys: 'Ctrl+D', text: 'Duplicate this frame' },
  { keys: '+ − 0', text: 'Zoom in, zoom out, fit the page' },
  { keys: 'F', text: 'Focus mode' },
  { keys: '?', text: 'This cheat sheet' },
  { keys: 'Delete', text: 'Remove a lasso piece or a selected sound' },
]

function typingTarget(event: KeyboardEvent): boolean {
  const el = event.target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

function clampZoom(value: number): number {
  return Math.max(0.25, Math.min(4, value))
}

export function App() {
  const storeRef = useRef<FrameStore | null>(null)
  if (!storeRef.current) storeRef.current = new FrameStore()
  const store = storeRef.current
  const audioRef = useRef<AudioEngine | null>(null)
  if (audioRef.current === null) {
    try {
      audioRef.current = new AudioEngine()
    } catch (error) {
      console.error(error)
    }
  }
  const audio = audioRef.current

  const [ready, setReady] = useState(false)
  const [rev, setRev] = useState(0)
  const [name, setName] = useState('My Cartoon')
  const [tool, setTool] = useState<ToolName>('pencil')
  const [color, setColor] = useState('#1a1a1a')
  const [size, setSize] = useState(8)
  const [fps, setFps] = useState<Fps>(12)
  const [playMode, setPlayMode] = useState<PlayMode>('upto')
  const [onion, setOnion] = useState<OnionSettings>({ prev: true, next: false, opacity: 0.4 })
  const [clips, setClips] = useState<Clip[]>([])
  const [customSounds, setCustomSounds] = useState<CustomSound[]>([])
  const [durations, setDurations] = useState<Record<string, number>>({})
  const [selectedSoundId, setSelectedSoundId] = useState<string | null>('boing')
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [watchIndex, setWatchIndex] = useState<number | null>(null)
  const [recording, setRecording] = useState(false)
  const [status, setStatus] = useState('Getting ready')
  const [note, setNote] = useState('')
  const [exportState, setExportState] = useState<ExportState | null>(null)
  const [confirming, setConfirming] = useState<{ title: string; text: string; yes: string; run: () => void } | null>(null)
  const [help, setHelp] = useState(false)
  const [credits, setCredits] = useState(false)
  const [focus, setFocus] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [stamps, setStamps] = useState<Stamp[]>([])
  const [panels, setPanels] = useState(() => ({
    tools: true,
    layers: typeof window === 'undefined' ? true : window.innerWidth >= 1180,
    sounds: typeof window === 'undefined' ? true : window.innerHeight >= 820,
    timeline: true,
  }))
  const [tipState, setTipState] = useState<TipState | null>(null)

  const hostRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLDivElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const playCtrl = useRef<PlayController | null>(null)
  const playToken = useRef(0)
  const recordRef = useRef<LiveRecording | null>(null)
  const nameRef = useRef(name)
  const fpsRef = useRef(fps)
  const playModeRef = useRef(playMode)
  const onionRef = useRef(onion)
  const clipsRef = useRef(clips)
  const customRef = useRef(customSounds)
  const toolRef = useRef(tool)
  const colorRef = useRef(color)
  const sizeRef = useRef(size)
  const zoomRef = useRef(zoom)
  const panRef = useRef(pan)
  const spaceRef = useRef(false)
  const spacePanned = useRef(false)
  const selectedClipRef = useRef<string | null>(null)
  const readyRef = useRef(false)
  nameRef.current = name
  fpsRef.current = fps
  playModeRef.current = playMode
  onionRef.current = onion
  clipsRef.current = clips
  customRef.current = customSounds
  toolRef.current = tool
  colorRef.current = color
  sizeRef.current = size
  zoomRef.current = zoom
  panRef.current = pan
  selectedClipRef.current = selectedClipId
  readyRef.current = ready

  useEffect(() => {
    store.setListener(() => setRev((value) => value + 1))
  }, [store])

  useEffect(() => {
    let cancel = false
    void (async () => {
      try {
        await loadCartoonFonts()
      } catch (error) {
        console.error(error)
      }
      const saved = await loadAutosave().catch(() => null)
      const project = saved ? migrateProject(saved, new Blob([], { type: 'image/png' })) : null
      if (project) {
        await store.restore(project)
        if (cancel) return
        setName(project.name || 'My Cartoon')
        setFps(project.fps)
        setPlayMode(project.playMode)
        setOnion(project.onion)
        store.setOnion(project.onion)
        setClips(project.clips)
        setCustomSounds(project.customSounds)
        if (audio) {
          for (const sound of project.customSounds) {
            try {
              await audio.loadBlob(sound.id, sound.blob)
            } catch (error) {
              console.error(error)
            }
          }
        }
      } else {
        await store.initNew()
        store.setOnion({ prev: true, next: false, opacity: 0.4 })
      }
      const savedStamps = await listStamps().catch(() => [])
      if (cancel) return
      setStamps(savedStamps)
      setReady(true)
      setStatus('Saved')
      setRev((value) => value + 1)
    })()
    return () => {
      cancel = true
    }
  }, [audio, store])

  useEffect(() => {
    if (!audio) return
    let cancel = false
    void (async () => {
      const next: Record<string, number> = {}
      for (const sound of BUILTIN_SOUNDS) {
        try {
          next[sound.id] = await audio.loadUrl(sound.id, sound.file)
        } catch (error) {
          console.error(error)
        }
      }
      if (!cancel) setDurations((map) => ({ ...map, ...next }))
    })()
    return () => {
      cancel = true
    }
  }, [audio])

  useEffect(() => {
    if (!ready) return
    setStatus('Saving…')
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          await writeAutosave(await collect())
          setStatus('Saved')
        } catch (error) {
          console.error(error)
          setStatus('Not saved')
        }
      })()
    }, 700)
    return () => window.clearTimeout(timer)
    // collect reads the latest refs; rev covers drawing edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, rev, name, fps, playMode, onion, clips, customSounds])

  useEffect(() => {
    const stage = hostRef.current
    const paper = paperRef.current
    if (!stage || !paper || !ready) return
    const fit = () => {
      const box = stage.getBoundingClientRect()
      const maxW = Math.max(160, box.width - 16)
      const maxH = Math.max(90, box.height - 16)
      const scale = Math.min(maxW / 1920, maxH / 1080)
      paper.style.width = `${Math.max(160, Math.floor(1920 * scale))}px`
      paper.style.height = `${Math.max(90, Math.floor(1080 * scale))}px`
    }
    fit()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', fit)
      return () => window.removeEventListener('resize', fit)
    }
    const observer = new ResizeObserver(fit)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [ready, focus, panels])

  useEffect(() => {
    const paper = paperRef.current
    if (!paper || !ready) return
    const canvas = store.display
    canvas.className = 'paper-canvas'
    canvas.dataset.testid = 'canvas'
    if (canvas.parentElement !== paper) paper.appendChild(canvas)

    const pointers = new Map<number, { x: number; y: number }>()
    let mode: 'none' | 'draw' | 'shape' | 'lasso' | 'move' | 'pan' | 'text' = 'none'
    let points: Point[] = []
    let origin = { x: 0, y: 0 }
    let last = { x: 0, y: 0 }
    let pinch = 0
    let zoom0 = 1
    let pan0 = { x: 0, y: 0 }
    let mid0 = { x: 0, y: 0 }
    let textId: string | null = null
    let textOrigin = { x: 0, y: 0, px: 0, py: 0 }

    const style = () => ({
      tool: (toolRef.current === 'marker' ? 'marker' : toolRef.current === 'eraser' ? 'eraser' : 'pencil') as 'pencil' | 'marker' | 'eraser',
      color: colorRef.current,
      size: sizeRef.current,
      pressure: toolRef.current === 'pencil',
    })

    const local = (event: PointerEvent) => canvasPoint(canvas, event.clientX, event.clientY)

    const stopPinch = () => {
      pinch = 0
    }

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 5) return
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (pointers.size >= 2) {
        if (mode === 'draw') store.finishStroke(points, style())
        if (mode === 'shape') store.cancelPreview()
        mode = 'none'
        points = []
        const pts = [...pointers.values()]
        pinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1
        zoom0 = zoomRef.current
        pan0 = { ...panRef.current }
        mid0 = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }
        return
      }
      const hand = toolRef.current === 'hand' || spaceRef.current || event.button === 1
      if (hand) {
        mode = 'pan'
        origin = { x: event.clientX - panRef.current.x, y: event.clientY - panRef.current.y }
        return
      }
      const point = local(event)
      const currentTool = event.button === 5 ? 'eraser' : toolRef.current
      if (currentTool === 'eyedropper') {
        const picked = store.pickColor(point.x, point.y)
        if (picked) setColor(picked)
        return
      }
      if (currentTool === 'fill') {
        store.fillAt(point.x, point.y, colorRef.current)
        return
      }
      if (currentTool === 'text') {
        const hit = store.hitTextAt(point.x, point.y)
        if (hit) {
          const item = store.textItems().find((entry) => entry.id === hit)
          store.arm()
          textId = hit
          textOrigin = { x: item?.x || point.x, y: item?.y || point.y, px: point.x, py: point.y }
          mode = 'text'
        } else {
          void store.addText(point.x, point.y, colorRef.current)
        }
        return
      }
      if (currentTool === 'lasso') {
        if (store.view().floating) {
          mode = 'move'
          last = point
          return
        }
        mode = 'lasso'
        points = [{ x: point.x, y: point.y, pressure: 0.5 }]
        store.showLasso(points)
        return
      }
      if (currentTool === 'line' || currentTool === 'circle' || currentTool === 'rect') {
        if (!store.canDraw()) return
        mode = 'shape'
        origin = point
        store.beginStroke()
        return
      }
      if (!store.canDraw()) return
      mode = 'draw'
      store.beginStroke()
      const pressure = event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : 0.5
      points = [{ x: point.x, y: point.y, pressure }]
      store.paintStroke(points, currentTool === 'eraser' ? { ...style(), tool: 'eraser' } : style())
      canvas.setPointerCapture?.(event.pointerId)
    }

    const onMove = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId) && mode === 'none') return
      if (pointers.has(event.pointerId)) pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (pointers.size >= 2 && pinch > 0) {
        const pts = [...pointers.values()]
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }
        setZoom(clampZoom(zoom0 * (dist / pinch)))
        setPan({ x: pan0.x + (mid.x - mid0.x), y: pan0.y + (mid.y - mid0.y) })
        return
      }
      if (mode === 'pan') {
        if (spaceRef.current) spacePanned.current = true
        setPan({ x: event.clientX - origin.x, y: event.clientY - origin.y })
        return
      }
      const point = local(event)
      if (mode === 'text' && textId) {
        void store.updateText(textId, { x: textOrigin.x + (point.x - textOrigin.px), y: textOrigin.y + (point.y - textOrigin.py) }, false)
        return
      }
      if (mode === 'move') {
        store.moveFloating(point.x - last.x, point.y - last.y)
        last = point
        return
      }
      if (mode === 'lasso') {
        points.push({ x: point.x, y: point.y, pressure: 0.5 })
        store.showLasso(points)
        return
      }
      if (mode === 'shape') {
        const kind = toolRef.current === 'circle' ? 'circle' : toolRef.current === 'rect' ? 'rect' : 'line'
        store.previewShape(kind, origin.x, origin.y, point.x, point.y, colorRef.current, sizeRef.current, event.shiftKey)
        return
      }
      if (mode === 'draw') {
        const events = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event]
        for (const sample of events) {
          const at = canvasPoint(canvas, sample.clientX, sample.clientY)
          const pressure = sample.pointerType === 'pen' && sample.pressure > 0 ? sample.pressure : 0.5
          points.push({ x: at.x, y: at.y, pressure })
        }
        const currentTool = toolRef.current === 'eraser' || event.button === 5 ? 'eraser' : style().tool
        store.paintStroke(points, { ...style(), tool: currentTool === 'eraser' ? 'eraser' : style().tool })
      }
    }

    const onUp = (event: PointerEvent) => {
      pointers.delete(event.pointerId)
      if (pointers.size < 2) stopPinch()
      const point = local(event)
      if (mode === 'text') {
        store.commitArmed()
        textId = null
      } else if (mode === 'lasso') {
        points.push({ x: point.x, y: point.y, pressure: 0.5 })
        store.finishLasso(points)
      } else if (mode === 'shape') {
        const kind = toolRef.current === 'circle' ? 'circle' : toolRef.current === 'rect' ? 'rect' : 'line'
        store.finishShape(kind, origin.x, origin.y, point.x, point.y, colorRef.current, sizeRef.current, event.shiftKey)
      } else if (mode === 'draw') {
        store.finishStroke(points, style())
      }
      if (mode !== 'pan' && pointers.size === 0) mode = 'none'
      if (pointers.size === 0 && mode === 'pan') mode = 'none'
      points = []
    }

    paper.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.08 : 0.92
      setZoom(clampZoom(zoomRef.current * factor))
    }
    paper.addEventListener('wheel', wheel, { passive: false })
    const gesture = (event: Event) => event.preventDefault()
    paper.addEventListener('gesturestart', gesture)
    return () => {
      paper.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      paper.removeEventListener('wheel', wheel)
      paper.removeEventListener('gesturestart', gesture)
    }
  }, [ready, store])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typingTarget(event)) return
      const key = event.key.toLowerCase()
      if (event.key === ' ' ) {
        event.preventDefault()
        if (event.type === 'keydown' && !event.repeat) {
          spaceRef.current = true
          spacePanned.current = false
        }
        if (event.type === 'keyup') {
          spaceRef.current = false
          if (!spacePanned.current) void togglePlay()
        }
        return
      }
      if (event.type !== 'keydown' || event.repeat) return
      if ((event.metaKey || event.ctrlKey) && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) store.redo()
        else store.undo()
        return
      }
      if ((event.metaKey || event.ctrlKey) && key === 'y') {
        event.preventDefault()
        store.redo()
        return
      }
      if ((event.metaKey || event.ctrlKey) && key === 'd') {
        event.preventDefault()
        void duplicateFrame()
        return
      }
      if (key === '?' || (event.shiftKey && event.key === '/')) {
        setHelp((open) => !open)
        return
      }
      if (key === 'f') {
        setFocus((value) => !value)
        return
      }
      if (key === '=' || key === '+') {
        setZoom((value) => clampZoom(value * 1.15))
        return
      }
      if (key === '-' || key === '_') {
        setZoom((value) => clampZoom(value / 1.15))
        return
      }
      if (key === '0') {
        setZoom(1)
        setPan({ x: 0, y: 0 })
        return
      }
      if (key === '[' || key === ']') {
        const steps = [4, 8, 16, 28, 48, 72]
        const at = steps.indexOf(sizeRef.current)
        const next = key === ']' ? steps[Math.min(steps.length - 1, (at < 0 ? 1 : at) + 1)] : steps[Math.max(0, (at < 0 ? 1 : at) - 1)]
        setSize(next)
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (store.view().floating) {
          event.preventDefault()
          store.deleteFloating()
          return
        }
        if (selectedClipRef.current) {
          event.preventDefault()
          removeClip(selectedClipRef.current)
        }
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const tools: Record<string, ToolName> = {
        b: 'pencil',
        m: 'marker',
        e: 'eraser',
        g: 'fill',
        i: 'eyedropper',
        q: 'lasso',
        h: 'hand',
        t: 'text',
        l: 'line',
        o: 'circle',
        r: 'rect',
        a: 'pencil',
      }
      if (key === 'a') {
        event.preventDefault()
        void togglePlay()
        return
      }
      if (tools[key] && key !== 'a') setTool(tools[key])
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
    }
    // keyboard handlers call the latest closures through refs and function declarations below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store])

  useEffect(() => {
    const flush = () => {
      if (!readyRef.current) return
      void collect().then((project) => writeAutosave(project)).catch(() => undefined)
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  const view = store.view()
  const holds = view.holds
  const selected = store.selectedText()

  useEffect(() => {
    setClips((list) => {
      const frameHolds = store.frames.map((frame) => frame.hold)
      let changed = false
      const next = list.map((clip) => {
        let index = store.frames.findIndex((frame) => frame.id === clip.frameId)
        if (index < 0) index = 0
        const frame = store.frames[index]
        if (!frame) return clip
        const placed = placeClip(frameHolds, index, clip.offset)
        if (clip.frameId === frame.id && clip.offset === placed.offset && clip.startFrame === placed.startFrame) return clip
        changed = true
        return { ...clip, frameId: frame.id, offset: placed.offset, startFrame: placed.startFrame }
      })
      return changed ? next : list
    })
  }, [rev, store])

  const sounds = useMemo(() => {
    const builtin = BUILTIN_SOUNDS.map((sound) => ({
      id: sound.id,
      name: sound.name,
      kind: sound.kind,
      durationSec: durations[sound.id] || (sound.kind === 'music' ? 12 : 0.6),
    }))
    const mine = customSounds.map((sound) => ({
      id: sound.id,
      name: sound.name,
      kind: 'mine' as const,
      durationSec: durations[sound.id] || sound.durationSec || 1,
    }))
    return [...builtin, ...mine]
  }, [customSounds, durations])

  const timelineClips: TimelineClip[] = clips.map((clip) => ({
    id: clip.id,
    name: clip.name,
    track: clip.track,
    startFrame: clip.startFrame,
    durationSec: clip.durationSec,
    soundId: clip.soundId,
    volume: clip.volume,
  }))
  const selectedClip = timelineClips.find((clip) => clip.id === selectedClipId) || null
  const outputFrames = Math.max(1, outputLength(holds.length ? holds : [1]))
  const shownOutput = playMode === 'upto' ? outputStart(holds, view.index) + Math.max(1, holds[view.index] || 1) : outputFrames
  const playSeconds = projectDuration(
    shownOutput,
    fps,
    clips.filter((clip) => clip.startFrame < shownOutput),
  )
  const playHead = playing && watchIndex !== null ? watchIndex : outputStart(holds, view.index)
  const badge = !ready
    ? 'Getting the paper ready'
    : playing
      ? `Watching · frame ${view.index + 1}`
      : `Frame ${view.index + 1} of ${Math.max(1, view.frameIds.length)} · ${Math.round(zoom * 100)}%`

  async function collect(): Promise<DeskProject> {
    await store.flush()
    const project = store.project()
    project.name = nameRef.current || 'My Cartoon'
    project.fps = fpsRef.current
    project.playMode = playModeRef.current
    project.onion = onionRef.current
    project.clips = clipsRef.current
    project.customSounds = customRef.current
    project.savedAt = Date.now()
    return project
  }

  function guardLength(): boolean {
    if (store.frames.length >= MAX_FRAMES) {
      setNote(`This cartoon is full at ${MAX_FRAMES} frames.`)
      return false
    }
    return true
  }

  async function addFrame() {
    if (!guardLength()) return
    await store.addFrame()
  }

  async function duplicateFrame() {
    if (!guardLength()) return
    await store.duplicateFrame()
  }

  function askDeleteFrame() {
    if (store.frames.length <= 1) return
    const deletedId = store.frames[store.index]?.id
    const deletedIndex = store.index
    setConfirming({
      title: 'Delete this frame?',
      text: 'The drawing on this sheet goes away. Held layers stay.',
      yes: 'Delete frame',
      run: () => {
        void (async () => {
          const result = await store.deleteFrame()
          if (result < 0) return
          setClips((list) =>
            list.map((clip) => {
              if (clip.frameId !== deletedId) return clip
              const next = store.frames[Math.min(deletedIndex, store.frames.length - 1)]
              return next ? { ...clip, frameId: next.id, offset: 0 } : clip
            }),
          )
        })()
      },
    })
  }

  function stopPlay() {
    playToken.current += 1
    playCtrl.current?.stop()
    playCtrl.current = null
    setPlaying(false)
    setWatchIndex(null)
  }

  async function togglePlay() {
    if (playCtrl.current || playing) {
      stopPlay()
      return
    }
    if (!readyRef.current || !audio) return
    const token = ++playToken.current
    setPlaying(true)
    setWatchIndex(0)
    audio.stopPreview()
    await audio.resume()
    await store.flush()
    if (playToken.current !== token) return
    const frameHolds = store.frames.map((frame) => frame.hold)
    const last =
      playModeRef.current === 'upto'
        ? outputStart(frameHolds, store.index) + Math.max(1, frameHolds[store.index] || 1) - 1
        : outputLength(frameHolds) - 1
    const range = clipsRef.current.filter((clip) => clip.startFrame <= last)
    const durationSec = projectDuration(last + 1, fpsRef.current, range)
    const controller = playCartoon({
      store,
      audio,
      from: 0,
      to: last,
      fps: fpsRef.current,
      clips: range,
      durationSec,
      sourceFor: (output) => sourceAtOutput(frameHolds, output),
      onFrame: (output) => {
        if (playToken.current === token) setWatchIndex(output)
      },
    })
    if (playToken.current !== token) {
      controller.stop()
      return
    }
    playCtrl.current = controller
    await controller.done
    if (playToken.current === token) {
      playCtrl.current = null
      setPlaying(false)
      setWatchIndex(null)
    }
  }

  function addClip(soundId: string, track: TrackName, outputFrame: number) {
    const sound = sounds.find((item) => item.id === soundId)
    if (!sound) {
      setNote('Tap a sound first.')
      return
    }
    const frameHolds = store.frames.map((frame) => frame.hold)
    const source = sourceAtOutput(frameHolds, outputFrame)
    const frame = store.frames[source]
    if (!frame) return
    const offset = Math.max(0, outputFrame - outputStart(frameHolds, source))
    const placed = placeClip(frameHolds, source, offset)
    const clip: Clip = {
      id: uid('clip'),
      soundId,
      name: sound.name,
      track,
      frameId: frame.id,
      offset: placed.offset,
      startFrame: placed.startFrame,
      durationSec: sound.durationSec || 1,
      volume: track === 'music' ? 0.55 : 0.85,
    }
    setClips((list) => [...list, clip])
    setSelectedClipId(clip.id)
    setSelectedSoundId(soundId)
  }

  function moveClip(id: string, track: TrackName, outputFrame: number) {
    const frameHolds = store.frames.map((frame) => frame.hold)
    const source = sourceAtOutput(frameHolds, outputFrame)
    const frame = store.frames[source]
    if (!frame) return
    const offset = Math.max(0, outputFrame - outputStart(frameHolds, source))
    const placed = placeClip(frameHolds, source, offset)
    setClips((list) =>
      list.map((clip) =>
        clip.id === id ? { ...clip, track, frameId: frame.id, offset: placed.offset, startFrame: placed.startFrame } : clip,
      ),
    )
  }

  function removeClip(id: string) {
    setClips((list) => list.filter((clip) => clip.id !== id))
    setSelectedClipId((current) => (current === id ? null : current))
  }

  async function addCustom(label: string, blob: Blob, mime: string) {
    const id = uid('mine')
    let durationSec = 1
    if (audio) {
      try {
        durationSec = await audio.loadBlob(id, blob)
        audio.preview(id)
      } catch (error) {
        console.error(error)
        setNote('That audio could not be previewed here. It can still go into the video.')
      }
    }
    const sound: CustomSound = { id, name: label, mime, blob, durationSec }
    setCustomSounds((list) => [...list, sound])
    setDurations((map) => ({ ...map, [id]: durationSec }))
    setSelectedSoundId(id)
    setPanels((current) => ({ ...current, sounds: true, timeline: true }))
  }

  async function toggleRecord() {
    if (!audio) {
      setNote('This browser cannot play or record sound.')
      return
    }
    if (recordRef.current) {
      const live = recordRef.current
      recordRef.current = null
      setRecording(false)
      try {
        const blob = await live.stop()
        await addCustom(`My sound ${customRef.current.length + 1}`, blob, live.mime)
      } catch (error) {
        console.error(error)
        setNote('The recording did not finish. Try again.')
      }
      return
    }
    try {
      await audio.resume()
      recordRef.current = await startRecording()
      setRecording(true)
    } catch (error) {
      console.error(error)
      setNote('The microphone was not available. You can still add an MP3 or WAV.')
    }
  }

  async function uploadAudio(file: File) {
    const looksAudio = /audio\/|mpeg|wav|mp3|ogg|mp4/i.test(file.type) || /\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name)
    if (!looksAudio) {
      setNote('Please choose an MP3 or WAV file.')
      return
    }
    if (file.size > 20 * 1024 * 1024) {
      setNote('That file is over 20 MB. Try a shorter sound.')
      return
    }
    const label = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'My track'
    await addCustom(label, file, file.type || 'audio/mpeg')
  }

  async function saveFile() {
    try {
      const project = await collect()
      const blob = await buildProjectFile(project)
      downloadBlob(blob, `${safeFilename(nameRef.current, 'my-cartoon')}.lighttable.json`)
      setStatus('Saved')
    } catch (error) {
      console.error(error)
      setNote('Could not save the cartoon file.')
    }
  }

  async function openFile(file: File) {
    try {
      stopPlay()
      const project = await readProjectFile(file)
      await store.restore(project)
      setName(project.name)
      setFps(project.fps)
      setPlayMode(project.playMode)
      setOnion(project.onion)
      store.setOnion(project.onion)
      setClips(project.clips)
      setCustomSounds(project.customSounds)
      setSelectedClipId(null)
      if (audio) {
        for (const sound of project.customSounds) {
          try {
            const duration = await audio.loadBlob(sound.id, sound.blob)
            setDurations((map) => ({ ...map, [sound.id]: duration }))
          } catch (error) {
            console.error(error)
          }
        }
      }
      setNote(`Opened “${project.name}”.`)
      setRev((value) => value + 1)
    } catch (error) {
      console.error(error)
      setNote(error instanceof Error ? error.message : 'Could not open that file.')
    }
  }

  function askNew() {
    setConfirming({
      title: 'Start a new cartoon?',
      text: 'This clears the cartoon on this device. A saved file can be opened again.',
      yes: 'Start new',
      run: () => {
        void (async () => {
          stopPlay()
          setClips([])
          setCustomSounds([])
          setSelectedClipId(null)
          setName('My Cartoon')
          setFps(12)
          setPlayMode('upto')
          const fresh = { prev: true, next: false, opacity: 0.4 }
          setOnion(fresh)
          await clearAutosave()
          await store.initNew()
          store.setOnion(fresh)
          setRev((value) => value + 1)
        })()
      },
    })
  }

  async function exportVideo() {
    if (exportState || !ready) return
    setExportState({ phase: 'Getting your drawings ready…' })
    try {
      audio?.stopPreview()
      stopPlay()
      await store.flush()
      const frameHolds = store.frames.map((frame) => frame.hold)
      const visual = outputLength(frameHolds)
      const duration = projectDuration(visual, fpsRef.current, clipsRef.current)
      const total = holdFrameCount(visual, fpsRef.current, duration)
      const jpegs: Blob[] = []
      for (let index = 0; index < store.frames.length; index += 1) {
        jpegs.push(await store.flattenFrame(index))
        setExportState({ phase: `Drawing frame ${index + 1} of ${store.frames.length}…` })
      }
      const exportClips = []
      for (const clip of clipsRef.current) {
        if (clip.startFrame >= visual) continue
        const custom = customRef.current.find((sound) => sound.id === clip.soundId)
        const builtin = builtinById(clip.soundId)
        const item = await clipToExport(
          clip,
          custom ? { blob: custom.blob, mime: custom.mime, filename: `${custom.name}.${extensionForMime(custom.mime, custom.name)}` } : null,
          builtin?.file ?? null,
        )
        if (item) exportClips.push(item)
      }
      const result = await requestMp4({
        name: nameRef.current,
        fps: fpsRef.current,
        frames: jpegs,
        repeats: frameHolds,
        holdFrames: Math.max(0, total - visual),
        clips: exportClips,
        onProgress: (phase, ratio) => {
          if (phase === 'upload' && ratio < 1) setExportState({ phase: `Sending frames… ${Math.round(ratio * 100)}%` })
          else setExportState({ phase: 'Building your 1080p video…' })
        },
      })
      const filename = `${safeFilename(nameRef.current, 'my-cartoon')}.mp4`
      setExportState({
        phase: 'ready',
        url: URL.createObjectURL(result.blob),
        filename,
        accel: result.accel,
        encoder: result.encoder,
      })
    } catch (error) {
      console.error(error)
      setExportState(null)
      setNote(error instanceof Error ? error.message : 'Could not make the video.')
    }
  }

  async function makeStamp() {
    const blob = await store.selectionBlob()
    if (!blob) {
      setNote('Circle a piece with the lasso first.')
      return
    }
    const image = await decodeImage(blob).catch(() => null)
    const thumbCanvas = document.createElement('canvas')
    thumbCanvas.width = 96
    thumbCanvas.height = 54
    const ctx = thumbCanvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, 96, 54)
      if (image) ctx.drawImage(image, 0, 0, 96, 54)
    }
    if (image) releaseImage(image)
    const stamp: Stamp = {
      id: uid('stamp'),
      name: `Stamp ${stamps.length + 1}`,
      png: blob,
      thumb: thumbCanvas.toDataURL('image/png'),
      createdAt: Date.now(),
    }
    await saveStamp(stamp)
    setStamps((list) => [stamp, ...list])
    setNote('Saved in your stamp box.')
  }

  function showTip(event: MouseEvent | FocusEvent) {
    const el = (event.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null
    if (!el) return
    const [title, hint, shortcut] = (el.getAttribute('data-tip') || '').split('|')
    const rect = el.getBoundingClientRect()
    const above = rect.top > 78
    const left = Math.max(90, Math.min(window.innerWidth - 90, rect.left + rect.width / 2))
    setTipState({
      title: title || 'Tool',
      hint: hint || '',
      shortcut: shortcut || '',
      left,
      top: above ? rect.top - 8 : rect.bottom + 8,
      above,
    })
  }

  const frameItems = view.frameIds.map((id, index) => ({
    id,
    thumb: view.thumbs[index] || '',
    hold: view.holds[index] || 1,
  }))

  return (
    <div
      className={focus ? 'app focus' : 'app'}
      data-sounds={durations.boing ? 'ready' : 'loading'}
      data-ready={ready ? 'yes' : 'no'}
      onPointerDown={() => void audio?.resume()}
      onMouseOver={showTip}
      onFocus={showTip}
      onMouseOut={(event) => {
        const next = event.relatedTarget as HTMLElement | null
        if (!next || !next.closest?.('[data-tip]')) setTipState(null)
      }}
    >
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">LT</span>
          <div>
            <h1>Light Table</h1>
            <p>Drawing desk</p>
          </div>
        </div>
        <label className="name-field">
          Name
          <input value={name} data-testid="cartoon-name" maxLength={60} onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="file-actions">
          <button type="button" data-tip={tip('Tools', 'Show or hide the pencils.')} onClick={() => setPanels((p) => ({ ...p, tools: !p.tools }))}>
            Tools
          </button>
          <button type="button" data-tip={tip('Layers', 'Show or hide layers and stamps.')} onClick={() => setPanels((p) => ({ ...p, layers: !p.layers }))}>
            Layers
          </button>
          <button type="button" data-tip={tip('Sounds', 'Show or hide the sound box.')} onClick={() => setPanels((p) => ({ ...p, sounds: !p.sounds, timeline: true }))}>
            Sounds
          </button>
          <button type="button" data-tip={tip('Timeline', 'Show or hide the filmstrip.')} onClick={() => setPanels((p) => ({ ...p, timeline: !p.timeline }))}>
            Timeline
          </button>
          <button type="button" data-testid="focus" data-tip={tip('Focus mode', 'Hide the panels and fill the screen with paper.', 'F')} onClick={() => setFocus(true)}>
            Focus
          </button>
          <button type="button" data-testid="zoom-out" data-tip={tip('Zoom out', 'See more of the page.', '−')} onClick={() => setZoom((value) => clampZoom(value / 1.15))}>
            −
          </button>
          <button type="button" data-testid="zoom-fit" data-tip={tip('Fit page', 'Put the whole page back on screen.', '0')} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}>
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" data-testid="zoom-in" data-tip={tip('Zoom in', 'Look closer.', '+')} onClick={() => setZoom((value) => clampZoom(value * 1.15))}>
            +
          </button>
          <button type="button" data-tip={tip('Shortcuts', 'See the keyboard keys.', '?')} onClick={() => setHelp(true)}>
            ?
          </button>
          <button type="button" data-tip={tip('New cartoon', 'Start a fresh cartoon.')} onClick={askNew}>
            New
          </button>
          <button type="button" data-testid="load-project" data-tip={tip('Open', 'Open a saved cartoon file.')} onClick={() => projectInput.current?.click()}>
            Open
          </button>
          <button type="button" data-testid="save-project" data-tip={tip('Save file', 'Download this cartoon so you can open it later.')} onClick={() => void saveFile()}>
            Save
          </button>
          <button type="button" className="primary" data-testid="export" data-tip={tip('Make video', 'Build a 1080p MP4 of this cartoon.')} onClick={() => void exportVideo()}>
            Make video
          </button>
          <span className="save-status" data-testid="save-status">
            {status}
          </span>
        </div>
        <input
          ref={projectInput}
          className="file"
          type="file"
          accept="application/json,.json,.lighttable.json"
          data-testid="project-file"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void openFile(file)
          }}
        />
      </header>
      {panels.tools && !focus ? (
        <Toolbar
          tool={tool}
          color={color}
          size={size}
          canUndo={view.canUndo}
          canRedo={view.canRedo}
          onTool={setTool}
          onColor={setColor}
          onSize={setSize}
          onUndo={() => store.undo()}
          onRedo={() => store.redo()}
          onClear={() => store.clearFrame()}
        />
      ) : (
        <div className="toolbar spacer" />
      )}
      <Stage hostRef={hostRef} paperRef={paperRef} badge={badge} zoom={zoom} pan={pan} floating={view.floating}>
        <button type="button" data-tip={tip('Flip', 'Mirror the piece left to right.')} onClick={() => store.flipFloating()}>
          Flip
        </button>
        <button type="button" data-tip={tip('Duplicate piece', 'Copy the piece and nudge it.')} onClick={() => store.duplicateFloating()}>
          Duplicate
        </button>
        <button type="button" className="danger" data-tip={tip('Delete piece', 'Remove the circled piece.')} onClick={() => store.deleteFloating()}>
          Delete
        </button>
        <button type="button" data-testid="save-stamp" data-tip={tip('Save as stamp', 'Keep this piece to use on any frame.')} onClick={() => void makeStamp()}>
          Save as stamp
        </button>
        <button type="button" data-tip={tip('Done', 'Stick the piece down on this layer.')} onClick={() => void store.bakeFloating()}>
          Done
        </button>
      </Stage>
      {panels.layers && !focus ? (
        <LayersPanel
          layers={view.layers}
          activeId={view.activeLayerId}
          text={selected}
          stamps={stamps}
          onSelect={(id) => void store.setActiveLayer(id)}
          onPatch={(id, patch, record = true) => void store.updateLayer(id, patch, record)}
          onArm={() => store.arm()}
          onCommit={() => store.commitArmed()}
          onAdd={(kind) => void store.addLayer(kind)}
          onDuplicate={(id) => void store.duplicateLayer(id)}
          onDelete={(id) => void store.deleteLayer(id)}
          onMove={(from, to) => void store.moveLayer(from, to)}
          onText={(patch, record = true) => {
            if (!view.selectedTextId) return
            void store.updateText(view.selectedTextId, patch, record)
          }}
          onStamp={(stamp, x, y) => {
            const canvas = store.display
            const hit = document.elementFromPoint(x, y)
            if (!hit || !hit.closest('[data-testid="canvas"], [data-testid="paper"]')) return
            const point = canvasPoint(canvas, x, y)
            void store.stampAt(stamp.png, point.x, point.y)
          }}
          onDeleteStamp={(id) => {
            void deleteStamp(id)
            setStamps((list) => list.filter((stamp) => stamp.id !== id))
          }}
        />
      ) : (
        <div className="side spacer" />
      )}
      {panels.timeline && !focus ? (
        <Timeline
          openSounds={panels.sounds}
          frames={frameItems}
          index={view.index}
          playHead={playHead}
          playing={playing}
          fps={fps}
          playMode={playMode}
          onion={onion}
          secondsLabel={`${playSeconds.toFixed(1)}s`}
          clips={timelineClips}
          sounds={sounds}
          selectedSoundId={selectedSoundId}
          selectedClip={selectedClip}
          recording={recording}
          micAvailable={microphoneAvailable()}
          onOnion={(next) => {
            setOnion(next)
            store.setOnion(next)
          }}
          onFps={setFps}
          onPlayMode={setPlayMode}
          onPlay={() => void togglePlay()}
          onAdd={() => void addFrame()}
          onDuplicate={() => void duplicateFrame()}
          onDelete={askDeleteFrame}
          onHold={(hold, index) => void store.setHold(index, hold)}
          onSelect={(index) => void store.select(index)}
          onScrub={(index) => void store.scrubTo(index)}
          onReorder={(from, to) => void store.moveFrame(from, to)}
          onPreview={(id) => audio?.preview(id)}
          onSelectSound={setSelectedSoundId}
          onAddClip={addClip}
          onMoveClip={moveClip}
          onVolume={(id, volume) => setClips((list) => list.map((clip) => (clip.id === id ? { ...clip, volume } : clip)))}
          onRemoveClip={removeClip}
          onRecord={() => void toggleRecord()}
          onUpload={(file) => void uploadAudio(file)}
          onCredits={() => setCredits(true)}
        />
      ) : (
        <div className="dock spacer" />
      )}
      {focus ? (
        <button type="button" className="exit-focus" data-testid="exit-focus" data-tip={tip('Exit focus', 'Bring the tools back.', 'F')} onClick={() => setFocus(false)}>
          Exit focus
        </button>
      ) : null}
      {tipState ? (
        <div
          className="tooltip"
          data-testid="tooltip"
          role="tooltip"
          style={{ left: tipState.left, top: tipState.top, transform: tipState.above ? 'translate(-50%, -100%)' : 'translate(-50%, 0)' }}
        >
          <strong>{tipState.title}</strong>
          <span>{tipState.hint}</span>
          {tipState.shortcut ? <em>{tipState.shortcut}</em> : null}
        </div>
      ) : null}
      {note ? (
        <button type="button" className="toast" onClick={() => setNote('')}>
          {note}
        </button>
      ) : null}
      {help ? (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="dialog">
            <h2>Keyboard shortcuts</h2>
            <ul className="cheat">
              {SHORTCUTS.map((row) => (
                <li key={row.keys}>
                  <kbd>{row.keys}</kbd>
                  <span>{row.text}</span>
                </li>
              ))}
            </ul>
            <p>Space and drag slides the page. Two fingers slide and pinch on a tablet. The mouse wheel zooms.</p>
            <button type="button" className="primary" onClick={() => setHelp(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
      {credits ? (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="dialog">
            <h2>Sound credits</h2>
            <p>{SOUND_CREDIT}</p>
            <button type="button" className="primary" onClick={() => setCredits(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
      {confirming ? (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="dialog">
            <h2>{confirming.title}</h2>
            <p>{confirming.text}</p>
            <div className="dialog-actions">
              <button type="button" onClick={() => setConfirming(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  const run = confirming.run
                  setConfirming(null)
                  run()
                }}
              >
                {confirming.yes}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {exportState ? (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="dialog">
            <h2>Make video</h2>
            {exportState.url ? (
              <>
                <video src={exportState.url} controls playsInline data-testid="export-video" />
                <p className="accel" data-testid="export-accel">
                  {exportState.accel === 'gpu' ? 'GPU encoding' : 'CPU encoding'}
                  {exportState.encoder ? ` · ${exportState.encoder}` : ''}
                </p>
                <a className="primary" href={exportState.url} download={exportState.filename}>
                  Download MP4
                </a>
              </>
            ) : (
              <p>{exportState.phase}</p>
            )}
            <button
              type="button"
              onClick={() =>
                setExportState((current) => {
                  if (current?.url) URL.revokeObjectURL(current.url)
                  return null
                })
              }
            >
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
