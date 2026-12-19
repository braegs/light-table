import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Fps, OnionSettings, PlayMode, TrackName } from '../types'
import { IconPlay, IconStop } from './Icons'
import { tip } from './tip'
import { outputLength, outputStart, sourceAtOutput } from '../lib/timeline'

export const SLOT = 28

export type TimelineFrame = { id: string; thumb: string; hold: number }
export type TimelineClip = {
  id: string
  name: string
  track: TrackName
  startFrame: number
  durationSec: number
  soundId: string
  volume: number
}
export type TimelineSound = { id: string; name: string; kind: 'sfx' | 'music' | 'mine'; durationSec: number }

export function Timeline({
  openSounds,
  frames,
  index,
  playHead,
  playing,
  fps,
  playMode,
  onion,
  secondsLabel,
  clips,
  sounds,
  selectedSoundId,
  selectedClip,
  recording,
  micAvailable,
  onOnion,
  onFps,
  onPlayMode,
  onPlay,
  onAdd,
  onDuplicate,
  onDelete,
  onHold,
  onSelect,
  onScrub,
  onReorder,
  onPreview,
  onSelectSound,
  onAddClip,
  onMoveClip,
  onVolume,
  onRemoveClip,
  onRecord,
  onUpload,
  onCredits,
}: {
  openSounds: boolean
  frames: TimelineFrame[]
  index: number
  playHead: number
  playing: boolean
  fps: Fps
  playMode: PlayMode
  onion: OnionSettings
  secondsLabel: string
  clips: TimelineClip[]
  sounds: TimelineSound[]
  selectedSoundId: string | null
  selectedClip: TimelineClip | null
  recording: boolean
  micAvailable: boolean
  onOnion: (onion: OnionSettings) => void
  onFps: (fps: Fps) => void
  onPlayMode: (mode: PlayMode) => void
  onPlay: () => void
  onAdd: () => void
  onDuplicate: () => void
  onDelete: () => void
  onHold: (hold: number, index: number) => void
  onSelect: (index: number) => void
  onScrub: (index: number) => void
  onReorder: (from: number, to: number) => void
  onPreview: (id: string) => void
  onSelectSound: (id: string) => void
  onAddClip: (soundId: string, track: TrackName, outputFrame: number) => void
  onMoveClip: (id: string, track: TrackName, outputFrame: number) => void
  onVolume: (id: string, volume: number) => void
  onRemoveClip: (id: string) => void
  onRecord: () => void
  onUpload: (file: File) => void
  onCredits: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [hover, setHover] = useState<TrackName | null>(null)
  const [ghost, setGhost] = useState<{ name: string; x: number; y: number } | null>(null)
  const [stretch, setStretch] = useState<{ index: number; hold: number } | null>(null)
  const holds = frames.map((frame, frameIndex) => (stretch && stretch.index === frameIndex ? stretch.hold : frame.hold))
  const width = Math.max(1, outputLength(holds)) * SLOT

  function outputAt(clientX: number, lane: HTMLElement): number {
    const rect = lane.getBoundingClientRect()
    return Math.max(0, Math.min(outputLength(holds) - 1, Math.floor((clientX - rect.left) / SLOT)))
  }

  function watchDrag(event: ReactPointerEvent<HTMLElement>, onMove: (x: number, y: number) => void, onUp: (x: number, y: number) => void) {
    const startX = event.clientX
    const startY = event.clientY
    let dragged = false
    const move = (ev: PointerEvent) => {
      if (!dragged && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return
      dragged = true
      onMove(ev.clientX, ev.clientY)
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (dragged) onUp(ev.clientX, ev.clientY)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <section className="dock" data-testid="timeline">
      <div className="transport">
        <button type="button" className={onion.prev ? 'active' : ''} data-testid="onion-prev" data-tip={tip('Previous onion', 'The frame before glows red, like thin paper on a light box.')} onClick={() => onOnion({ ...onion, prev: !onion.prev })}>
          Red onion
        </button>
        <button type="button" className={onion.next ? 'active' : ''} data-testid="onion-next" data-tip={tip('Next onion', 'The frame after glows blue.')} onClick={() => onOnion({ ...onion, next: !onion.next })}>
          Blue onion
        </button>
        <label className="opacity" data-tip={tip('Onion strength', 'How strong the ghost frames look.')}>
          Ghost {Math.round(onion.opacity * 100)}%
          <input type="range" min={10} max={75} value={Math.round(onion.opacity * 100)} data-testid="onion-opacity" aria-label="Onion skin opacity" onChange={(event) => onOnion({ ...onion, opacity: Number(event.target.value) / 100 })} />
        </label>
        <div className="seg" role="group" aria-label="Playback speed">
          {([6, 8, 12, 24] as Fps[]).map((value) => (
            <button key={value} type="button" className={fps === value ? 'active' : ''} data-testid={`fps-${value}`} data-tip={tip(`${value} fps`, 'How fast the cartoon plays.')} onClick={() => onFps(value)}>
              {value}
            </button>
          ))}
        </div>
        <div className="seg">
          <button type="button" className={playMode === 'upto' ? 'active' : ''} data-testid="play-mode-upto" data-tip={tip('Up to here', 'Play from the start and stop on this frame.', 'A')} onClick={() => onPlayMode('upto')}>
            Up to here
          </button>
          <button type="button" className={playMode === 'all' ? 'active' : ''} data-testid="play-mode-all" data-tip={tip('Whole cartoon', 'Play every frame.')} onClick={() => onPlayMode('all')}>
            Whole cartoon
          </button>
        </div>
        <button type="button" className="play" data-testid="play" data-tip={tip(playing ? 'Stop' : 'Play', 'Watch from frame 1.', 'A')} onClick={onPlay}>
          {playing ? <IconStop /> : <IconPlay />}
          {playing ? 'Stop' : 'Play'}
        </button>
        <span className="play-meta">{secondsLabel}</span>
        <button type="button" className="primary" data-testid="add-frame" data-tip={tip('Add frame', 'A fresh sheet after this one.')} onClick={onAdd}>
          Add frame
        </button>
        <button type="button" data-testid="duplicate-frame" data-tip={tip('Duplicate frame', 'Copy this drawing onto the next sheet so you do not start over.', 'Ctrl+D')} onClick={onDuplicate}>
          Duplicate
        </button>
        <button type="button" className="danger" data-testid="delete-frame" data-tip={tip('Delete frame', 'Throw this sheet away.')} onClick={onDelete} disabled={frames.length <= 1}>
          Delete
        </button>
        <button type="button" data-testid="hold-1" data-tip={tip('Hold 1 second', 'Keep this drawing on screen for one second.')} onClick={() => onHold(fps, index)}>
          1s
        </button>
        <button type="button" data-testid="hold-2" data-tip={tip('Hold 2 seconds', 'Keep this drawing on screen for two seconds.')} onClick={() => onHold(fps * 2, index)}>
          2s
        </button>
        <button type="button" data-testid="hold-3" data-tip={tip('Hold 3 seconds', 'Keep this drawing on screen for three seconds.')} onClick={() => onHold(fps * 3, index)}>
          3s
        </button>
      </div>
      {openSounds ? (
        <div className="sound-bin" data-testid="sound-bin">
          <div className="bin-row">
            {sounds.map((sound) => (
              <button
                key={sound.id}
                type="button"
                className={sound.id === selectedSoundId ? 'chip on' : 'chip'}
                data-testid={sound.kind === 'mine' ? `sound-mine-${sound.id}` : `sound-${sound.id}`}
                data-tip={tip(sound.name, 'Tap to hear it, then drag it onto a track or press Add.')}
                onClick={() => {
                  onSelectSound(sound.id)
                  onPreview(sound.id)
                }}
onPointerDown={(event) => {
                if (event.button !== 0) return
                const startX = event.clientX
                const startY = event.clientY
                let dragged = false
                const move = (ev: PointerEvent) => {
                  if (!dragged && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return
                  dragged = true
                  setGhost({ name: sound.name, x: ev.clientX, y: ev.clientY })
                  const lane = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-track]')
                  setHover((lane?.getAttribute('data-track') as TrackName) || null)
                }
                const up = (ev: PointerEvent) => {
                  window.removeEventListener('pointermove', move)
                  window.removeEventListener('pointerup', up)
                  setGhost(null)
                  setHover(null)
                  if (!dragged) return
                  const lane = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-track]') as HTMLElement | null
                  const track = lane?.getAttribute('data-track') as TrackName | null
                  if (!lane || (track !== 'sfx' && track !== 'music')) return
                  onAddClip(sound.id, track, outputAt(ev.clientX, lane))
                }
                window.addEventListener('pointermove', move)
                window.addEventListener('pointerup', up)
              }}
              >
                {sound.name}
              </button>
            ))}
            <button type="button" className={recording ? 'record hot' : ''} data-testid="record" data-tip={tip('Record', 'Record your voice or a sound. Needs localhost or https.')} onClick={onRecord} disabled={!micAvailable && !recording}>
              {recording ? 'Stop' : 'Record'}
            </button>
            <button type="button" data-testid="upload-audio" data-tip={tip('Add MP3 or WAV', 'Use your own public-domain sound.')} onClick={() => fileRef.current?.click()}>
              Add MP3/WAV
            </button>
            <input
              ref={fileRef}
              className="file"
              data-testid="audio-file"
              type="file"
              accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) onUpload(file)
              }}
            />
            <button type="button" data-tip={tip('Sound credits', 'These sounds are free to use. CC0.')} onClick={onCredits}>
              Credits
            </button>
            <button type="button" className="good" data-testid="add-sfx" data-tip={tip('Add to effects', 'Drop the chosen sound on the effects track at this frame.')} onClick={() => selectedSoundId && onAddClip(selectedSoundId, 'sfx', outputStart(holds, index))}>
              Add to effects
            </button>
            <button type="button" className="good" data-testid="add-music" data-tip={tip('Add to music', 'Drop the chosen sound on the music track at this frame.')} onClick={() => selectedSoundId && onAddClip(selectedSoundId, 'music', outputStart(holds, index))}>
              Add to music
            </button>
          </div>
          {!micAvailable ? <p className="hint-line">Microphone needs https or localhost. MP3 and WAV files work anywhere.</p> : null}
        </div>
      ) : null}
      {selectedClip ? (
        <div className="clip-editor">
          <strong>{selectedClip.name}</strong>
          <label>
            Volume
            <input type="range" min={0} max={100} value={Math.round(selectedClip.volume * 100)} data-testid="clip-volume" aria-label="Clip volume" onChange={(event) => onVolume(selectedClip.id, Number(event.target.value) / 100)} />
          </label>
          <button type="button" className="danger" data-testid="remove-clip" data-tip={tip('Remove sound', 'Take this sound off the timeline.')} onClick={() => onRemoveClip(selectedClip.id)}>
            Remove sound
          </button>
        </div>
      ) : null}
      <div
        className="scrub"
        data-testid="scrub-bar"
        data-tip={tip('Scrub', 'Drag across the frames to flip through them.')}
        onPointerDown={(event) => {
          const bar = event.currentTarget
          const scrub = (clientX: number) => {
            const output = outputAt(clientX, bar)
            onScrub(sourceAtOutput(holds, output))
          }
          scrub(event.clientX)
          const move = (ev: PointerEvent) => scrub(ev.clientX)
          const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }}
      >
        Drag across the frames to flip through the cartoon
      </div>
      <div className="timeline-scroll">
        <div className="timeline-inner" style={{ width }}>
          <div className="playhead" style={{ left: playHead * SLOT }} />
          <div className="frames" data-testid="filmstrip" style={{ width }}>
            {frames.map((frame, frameIndex) => (
              <button
                key={frame.id}
                type="button"
                className={frameIndex === index ? 'frame on' : 'frame'}
                data-testid={`frame-${frameIndex}`}
                style={{ width: holds[frameIndex] * SLOT }}
                data-tip={tip(`Frame ${frameIndex + 1}`, 'Tap to jump here. Drag to reorder. Drag the right edge to hold it longer.')}
                onClick={() => onSelect(frameIndex)}
                onPointerDown={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  const edge = event.clientX > rect.right - 14
                  if (edge) {
                    const startX = event.clientX
                    const startHold = frame.hold
                    let next = startHold
                    const move = (ev: PointerEvent) => {
                      next = Math.max(1, Math.min(96, startHold + Math.round((ev.clientX - startX) / SLOT)))
                      setStretch({ index: frameIndex, hold: next })
                    }
                    const up = () => {
                      window.removeEventListener('pointermove', move)
                      window.removeEventListener('pointerup', up)
                      setStretch(null)
                      if (next !== startHold) {
                        onHold(next, frameIndex)
                      }
                    }
                    window.addEventListener('pointermove', move)
                    window.addEventListener('pointerup', up)
                    return
                  }
                  watchDrag(
                    event,
                    () => undefined,
                    (x) => {
                      const strip = document.querySelector('[data-testid="filmstrip"]')
                      if (!strip) return
                      const box = strip.getBoundingClientRect()
                      const output = Math.max(0, Math.floor((x - box.left) / SLOT))
                      const to = sourceAtOutput(holds, output)
                      if (to !== frameIndex) onReorder(frameIndex, to)
                    },
                  )
                }}
              >
                {frame.thumb ? <img src={frame.thumb} alt="" /> : <span className="blank-thumb" />}
                <span>
                  {frameIndex + 1}
                  {holds[frameIndex] > 1 ? ` ×${holds[frameIndex]}` : ''}
                </span>
                <i className="hold-handle" data-testid={`hold-handle-${frameIndex}`} />
              </button>
            ))}
          </div>
          {(['sfx', 'music'] as TrackName[]).map((track) => (
            <div key={track} className={hover === track ? 'lane hover' : 'lane'} data-testid={`track-${track}`} data-track={track} style={{ width }}>
              {clips
                .filter((clip) => clip.track === track)
                .map((clip) => (
                  <button
                    key={clip.id}
                    type="button"
                    className={`clip ${track}`}
                    data-testid="clip"
                    data-sound={clip.soundId}
                    style={{ left: clip.startFrame * SLOT, width: Math.max(SLOT, clip.durationSec * fps * SLOT) }}
                    data-tip={tip(clip.name, 'Drag to move this sound. Tap to change the volume.')}
                    onPointerDown={(event) => {
                      const lane = event.currentTarget.parentElement as HTMLElement
                      watchDrag(
                        event,
                        () => undefined,
                        (x, y) => {
                          const hit = document.elementFromPoint(x, y)?.closest('[data-track]') as HTMLElement | null
                          const nextTrack = (hit?.getAttribute('data-track') as TrackName) || track
                          const target = hit || lane
                          onMoveClip(clip.id, nextTrack === 'music' ? 'music' : 'sfx', outputAt(x, target))
                        },
                      )
                    }}
                  >
                    {clip.name}
                  </button>
                ))}
            </div>
          ))}
        </div>
      </div>
      {ghost ? (
        <div className="drag-ghost" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>
          {ghost.name}
        </div>
      ) : null}
    </section>
  )
}
