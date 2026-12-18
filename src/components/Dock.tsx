import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { FRAME_PX } from '../layout';
import type { Clip, Fps, OnionSettings, PlayMode, TrackName } from '../types';
import { IconPlay, IconStop } from './Icons';

export type SoundChoice = {
  id: string;
  name: string;
  kind: 'sfx' | 'music' | 'mine';
  durationSec: number;
};

export function Dock({
  frames,
  currentIndex,
  activeIndex,
  fps,
  playMode,
  playing,
  onion,
  secondsLabel,
  sounds,
  clips,
  selectedSoundId,
  selectedClipId,
  recording,
  micAvailable,
  soundsOpen,
  onToggleSounds,
  onSelectFrame,
  onReorder,
  onAddFrame,
  onDuplicate,
  onDeleteFrame,
  canDelete,
  onPlay,
  onPlayMode,
  onFps,
  onOnion,
  onPreview,
  onSelectSound,
  onAddClip,
  onMoveClip,
  onSelectClip,
  onVolume,
  onRemoveClip,
  onRecord,
  onUpload,
  onCredits,
}: {
  frames: { id: string; thumb: string }[];
  currentIndex: number;
  activeIndex: number;
  fps: Fps;
  playMode: PlayMode;
  playing: boolean;
  onion: OnionSettings;
  secondsLabel: string;
  sounds: SoundChoice[];
  clips: Clip[];
  selectedSoundId: string | null;
  selectedClipId: string | null;
  recording: boolean;
  micAvailable: boolean;
  soundsOpen: boolean;
  onToggleSounds: () => void;
  onSelectFrame: (index: number) => void;
  onReorder: (from: number, to: number) => void;
  onAddFrame: () => void;
  onDuplicate: () => void;
  onDeleteFrame: () => void;
  canDelete: boolean;
  onPlay: () => void;
  onPlayMode: (mode: PlayMode) => void;
  onFps: (fps: Fps) => void;
  onOnion: (onion: OnionSettings) => void;
  onPreview: (id: string) => void;
  onSelectSound: (id: string) => void;
  onAddClip: (soundId: string, track: TrackName, startFrame: number) => void;
  onMoveClip: (id: string, track: TrackName, startFrame: number) => void;
  onSelectClip: (id: string | null) => void;
  onVolume: (id: string, volume: number) => void;
  onRemoveClip: (id: string) => void;
  onRecord: () => void;
  onUpload: (file: File) => void;
  onCredits: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [ghost, setGhost] = useState<{ name: string; x: number; y: number } | null>(null);
  const [hoverTrack, setHoverTrack] = useState<TrackName | null>(null);
  const selected = clips.find((clip) => clip.id === selectedClipId) || null;
  const clipReach = clips.reduce((max, clip) => {
    return Math.max(max, clip.startFrame * FRAME_PX + clip.durationSec * fps * FRAME_PX + 24);
  }, 0);
  const width = Math.max(frames.length * FRAME_PX, clipReach, 320);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const x = activeIndex * FRAME_PX;
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth;
    if (x < viewLeft + 12 || x + FRAME_PX > viewRight - 12) {
      scroller.scrollLeft = Math.max(0, x - scroller.clientWidth / 2 + FRAME_PX / 2);
    }
  }, [activeIndex]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        scroller.scrollLeft += event.deltaY;
        event.preventDefault();
      }
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <section className="dock" aria-label="Frames and sounds">
      <div className="transport">
        <div className="onion-group">
          <button
            type="button"
            className={onion.prev ? 'active' : ''}
            aria-pressed={onion.prev}
            title="Blue ghost of the previous frame, like thin paper on a light table"
            data-testid="onion-prev"
            onClick={() => onOnion({ ...onion, prev: !onion.prev })}
          >
            Onion previous
          </button>
          <button
            type="button"
            className={onion.next ? 'active' : ''}
            aria-pressed={onion.next}
            title="Red ghost of the next frame"
            data-testid="onion-next"
            onClick={() => onOnion({ ...onion, next: !onion.next })}
          >
            Next
          </button>
          <label className="opacity">
            Ghost {Math.round(onion.opacity * 100)}%
            <input
              type="range"
              min={10}
              max={75}
              value={Math.round(onion.opacity * 100)}
              data-testid="onion-opacity"
              aria-label="Onion skin opacity"
              onChange={(event) => onOnion({ ...onion, opacity: Number(event.target.value) / 100 })}
            />
          </label>
        </div>
        <div className="transport-play">
          <div className="seg" role="group" aria-label="Playback speed">
            {([6, 8, 12, 24] as Fps[]).map((value) => (
              <button
                key={value}
                type="button"
                className={fps === value ? 'active' : ''}
                data-testid={`fps-${value}`}
                onClick={() => onFps(value)}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="What to play">
            <button
              type="button"
              className={playMode === 'upto' ? 'active' : ''}
              data-testid="play-mode-upto"
              onClick={() => onPlayMode('upto')}
            >
              Up to here
            </button>
            <button
              type="button"
              className={playMode === 'all' ? 'active' : ''}
              data-testid="play-mode-all"
              onClick={() => onPlayMode('all')}
            >
              Whole cartoon
            </button>
          </div>
          <button type="button" className="play" data-testid="play" onClick={onPlay}>
            {playing ? <IconStop /> : <IconPlay />}
            {playing ? 'Stop' : 'Play'}
          </button>
          <div className="play-meta">
            <strong>{secondsLabel}</strong>
            <span>A or Space</span>
          </div>
        </div>
      </div>

      <div className="frame-actions">
        <button type="button" className="primary" data-testid="add-frame" onClick={onAddFrame}>
          Add frame
        </button>
        <button type="button" data-testid="duplicate-frame" onClick={onDuplicate}>
          Duplicate
        </button>
        <button type="button" className="danger" data-testid="delete-frame" onClick={onDeleteFrame} disabled={!canDelete}>
          Delete
        </button>
        <button type="button" onClick={() => scrollRef.current?.scrollBy({ left: -FRAME_PX * 3, behavior: 'smooth' })}>
          Frames left
        </button>
        <button type="button" onClick={() => scrollRef.current?.scrollBy({ left: FRAME_PX * 3, behavior: 'smooth' })}>
          Frames right
        </button>
        <button type="button" className={soundsOpen ? 'active' : ''} data-testid="toggle-sounds" onClick={onToggleSounds}>
          {soundsOpen ? 'Hide sounds' : 'Show sounds'}
        </button>
      </div>

      {soundsOpen ? (
        <div className="sound-bin" data-testid="sound-bin">
          <div className="bin-row">
            <span className="bin-label">Effects</span>
            {sounds
              .filter((sound) => sound.kind === 'sfx')
              .map((sound) => (
                <SoundChip
                  key={sound.id}
                  sound={sound}
                  selected={sound.id === selectedSoundId}
                  onPress={() => {
                    onSelectSound(sound.id);
                    onPreview(sound.id);
                  }}
                  onDragStart={() => setGhost({ name: sound.name, x: 0, y: 0 })}
                  onDragMove={(x, y) => {
                    setGhost({ name: sound.name, x, y });
                    setHoverTrack(trackAt(x, y));
                  }}
                  onDrop={(x, y) => {
                    setGhost(null);
                    setHoverTrack(null);
                    const track = trackAt(x, y);
                    const lane = laneElement(track);
                    if (!track || !lane) return;
                    onAddClip(sound.id, track, frameAt(lane, x, frames.length));
                  }}
                />
              ))}
          </div>
          <div className="bin-row">
            <span className="bin-label">Music</span>
            {sounds
              .filter((sound) => sound.kind === 'music')
              .map((sound) => (
                <SoundChip
                  key={sound.id}
                  sound={sound}
                  selected={sound.id === selectedSoundId}
                  onPress={() => {
                    onSelectSound(sound.id);
                    onPreview(sound.id);
                  }}
                  onDragStart={() => setGhost({ name: sound.name, x: 0, y: 0 })}
                  onDragMove={(x, y) => {
                    setGhost({ name: sound.name, x, y });
                    setHoverTrack(trackAt(x, y));
                  }}
                  onDrop={(x, y) => {
                    setGhost(null);
                    setHoverTrack(null);
                    const track = trackAt(x, y);
                    const lane = laneElement(track);
                    if (!track || !lane) return;
                    onAddClip(sound.id, track, frameAt(lane, x, frames.length));
                  }}
                />
              ))}
            <span className="bin-label">Mine</span>
            {sounds
              .filter((sound) => sound.kind === 'mine')
              .map((sound) => (
                <SoundChip
                  key={sound.id}
                  sound={sound}
                  selected={sound.id === selectedSoundId}
                  onPress={() => {
                    onSelectSound(sound.id);
                    onPreview(sound.id);
                  }}
                  onDragStart={() => setGhost({ name: sound.name, x: 0, y: 0 })}
                  onDragMove={(x, y) => {
                    setGhost({ name: sound.name, x, y });
                    setHoverTrack(trackAt(x, y));
                  }}
                  onDrop={(x, y) => {
                    setGhost(null);
                    setHoverTrack(null);
                    const track = trackAt(x, y);
                    const lane = laneElement(track);
                    if (!track || !lane) return;
                    onAddClip(sound.id, track, frameAt(lane, x, frames.length));
                  }}
                />
              ))}
            <button type="button" className={recording ? 'record hot' : 'record'} data-testid="record" onClick={onRecord} disabled={!micAvailable && !recording}>
              {recording ? 'Stop recording' : 'Record'}
            </button>
            <button type="button" data-testid="upload-audio" onClick={() => fileRef.current?.click()}>
              Add MP3/WAV
            </button>
            <input
              ref={fileRef}
              className="file"
              data-testid="audio-file"
              type="file"
              accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,.mp3,.wav,.m4a,.ogg"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onUpload(file);
              }}
            />
            <button type="button" onClick={onCredits}>
              Sound credits
            </button>
          </div>
          <div className="bin-actions">
            <button
              type="button"
              className="good"
              data-testid="add-sfx"
              onClick={() => selectedSoundId && onAddClip(selectedSoundId, 'sfx', currentIndex)}
            >
              Add to effects at this frame
            </button>
            <button
              type="button"
              className="good"
              data-testid="add-music"
              onClick={() => selectedSoundId && onAddClip(selectedSoundId, 'music', currentIndex)}
            >
              Add to music at this frame
            </button>
            <p className="hint-line">Drag a sound onto a track, or tap it and press Add. The last picture stays up while sounds finish.</p>
          </div>
          {!micAvailable ? <p className="hint-line">Microphone needs a secure page (https or localhost). Adding an MP3 or WAV works anywhere.</p> : null}
        </div>
      ) : null}

      {selected ? (
        <div className="clip-editor">
          <strong>{selected.name}</strong>
          <label>
            Volume {Math.round(selected.volume * 100)}%
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(selected.volume * 100)}
              data-testid="clip-volume"
              aria-label="Clip volume"
              onChange={(event) => onVolume(selected.id, Number(event.target.value) / 100)}
            />
          </label>
          <button type="button" className="danger" data-testid="remove-clip" onClick={() => onRemoveClip(selected.id)}>
            Remove sound
          </button>
        </div>
      ) : null}

      <div className="timeline-block">
        <div className="gutter" aria-hidden="true">
          <div className="gutter-spacer" />
          <div className="gutter-label">Effects</div>
          <div className="gutter-label">Music</div>
        </div>
        <div className="timeline-scroll" ref={scrollRef} data-testid="timeline">
          <div className="timeline-inner" style={{ width }}>
            <div className="playhead" style={{ left: activeIndex * FRAME_PX + 6 }} />
            <div className="frames" data-testid="filmstrip">
              {frames.map((frame, index) => (
                <button
                  key={frame.id}
                  type="button"
                  className={index === activeIndex ? 'frame on' : 'frame'}
                  style={{ width: FRAME_PX }}
                  data-testid={`frame-${index}`}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    const from = index;
                    watchDrag(event, {
                      onMove: () => undefined,
                      onDrop: (clientX) => {
                        const row = (event.currentTarget as HTMLElement).parentElement;
                        if (!row) return;
                        const rect = row.getBoundingClientRect();
                        const to = Math.max(0, Math.min(frames.length - 1, Math.round((clientX - rect.left) / FRAME_PX - 0.5)));
                        if (to !== from) onReorder(from, to);
                      },
                      onTap: () => onSelectFrame(from),
                    });
                  }}
                >
                  {frame.thumb ? <img src={frame.thumb} alt="" draggable={false} /> : <span className="blank-thumb" />}
                  <span>{index + 1}</span>
                </button>
              ))}
            </div>
            <Lane
              track="sfx"
              hover={hoverTrack === 'sfx'}
              clips={clips.filter((clip) => clip.track === 'sfx')}
              fps={fps}
              selectedClipId={selectedClipId}
              onSelectClip={onSelectClip}
              onMoveClip={onMoveClip}
              frameCount={frames.length}
            />
            <Lane
              track="music"
              hover={hoverTrack === 'music'}
              clips={clips.filter((clip) => clip.track === 'music')}
              fps={fps}
              selectedClipId={selectedClipId}
              onSelectClip={onSelectClip}
              onMoveClip={onMoveClip}
              frameCount={frames.length}
            />
          </div>
        </div>
      </div>
      {ghost ? (
        <div className="drag-ghost" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>
          {ghost.name}
        </div>
      ) : null}
    </section>
  );
}

function Lane({
  track,
  hover,
  clips,
  fps,
  selectedClipId,
  frameCount,
  onSelectClip,
  onMoveClip,
}: {
  track: TrackName;
  hover: boolean;
  clips: Clip[];
  fps: number;
  selectedClipId: string | null;
  frameCount: number;
  onSelectClip: (id: string | null) => void;
  onMoveClip: (id: string, track: TrackName, startFrame: number) => void;
}) {
  return (
    <div
      className={hover ? 'lane hover' : 'lane'}
      data-track={track}
      data-testid={`track-${track}`}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onSelectClip(null);
      }}
    >
      {clips.map((clip) => (
        <button
          key={clip.id}
          type="button"
          className={clip.id === selectedClipId ? `clip ${track} on` : `clip ${track}`}
          data-testid="clip"
          data-sound={clip.soundId}
          style={{
            left: clip.startFrame * FRAME_PX,
            width: Math.max(48, clip.durationSec * fps * FRAME_PX),
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            const grabbed = frameAt(event.currentTarget.parentElement as HTMLElement, event.clientX, frameCount) - clip.startFrame;
            watchDrag(event, {
              onMove: () => undefined,
              onDrop: (x, y) => {
                const nextTrack = trackAt(x, y) || track;
                const lane = laneElement(nextTrack);
                if (!lane) return;
                const frame = frameAt(lane, x, frameCount) - grabbed;
                onMoveClip(clip.id, nextTrack, Math.max(0, Math.min(frameCount - 1, frame)));
              },
              onTap: () => onSelectClip(clip.id),
            });
          }}
        >
          {clip.name}
        </button>
      ))}
    </div>
  );
}

function SoundChip({
  sound,
  selected,
  onPress,
  onDragStart,
  onDragMove,
  onDrop,
}: {
  sound: SoundChoice;
  selected: boolean;
  onPress: () => void;
  onDragStart: () => void;
  onDragMove: (x: number, y: number) => void;
  onDrop: (x: number, y: number) => void;
}) {
  return (
    <button
      type="button"
      className={selected ? 'chip on' : 'chip'}
      data-testid={`sound-${sound.id}`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        let started = false;
        watchDrag(event, {
          onMove: (x, y) => {
            if (!started) {
              started = true;
              onDragStart();
            }
            onDragMove(x, y);
          },
          onDrop: (x, y, moved) => {
            if (moved) onDrop(x, y);
          },
          onTap: onPress,
        });
      }}
    >
      {sound.name}
    </button>
  );
}

function watchDrag(
  event: ReactPointerEvent,
  hooks: {
    onMove: (x: number, y: number) => void;
    onDrop: (x: number, y: number, moved: boolean) => void;
    onTap: () => void;
  },
) {
  event.preventDefault();
  const pointer = event.pointerId;
  const startX = event.clientX;
  const startY = event.clientY;
  const target = event.currentTarget as HTMLElement;
  let moved = false;
  try {
    target.setPointerCapture(pointer);
  } catch {
    /* Safari can throw if the pointer already ended. */
  }
  const finish = (ev: PointerEvent) => {
    if (ev.pointerId !== pointer) return;
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', finish);
    target.removeEventListener('pointercancel', finish);
    if (moved) hooks.onDrop(ev.clientX, ev.clientY, true);
    else hooks.onTap();
  };
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointer) return;
    if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) moved = true;
    if (moved) hooks.onMove(ev.clientX, ev.clientY);
  };
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', finish);
  target.addEventListener('pointercancel', finish);
}

function trackAt(x: number, y: number): TrackName | null {
  const el = document.elementFromPoint(x, y);
  const lane = el?.closest('[data-track]');
  const name = lane?.getAttribute('data-track');
  return name === 'music' || name === 'sfx' ? name : null;
}

function laneElement(track: TrackName | null): HTMLElement | null {
  if (!track) return null;
  return document.querySelector(`[data-testid="track-${track}"]`);
}

function frameAt(el: HTMLElement, clientX: number, frameCount: number): number {
  const rect = el.getBoundingClientRect();
  const frame = Math.floor((clientX - rect.left) / FRAME_PX);
  return Math.max(0, Math.min(frameCount - 1, frame));
}
