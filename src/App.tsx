import { useEffect, useMemo, useRef, useState } from 'react';
import { Dock, type SoundChoice } from './components/Dock';
import { Stage } from './components/Stage';
import { Toolbar } from './components/Toolbar';
import { AudioEngine } from './lib/audioEngine';
import { downloadBlob, safeFilename } from './lib/blob';
import { canvasPoint, type Point } from './lib/draw';
import { clipToExport, requestMp4 } from './lib/exportVideo';
import { FrameStore, type DeskView } from './lib/frameStore';
import { clearAutosave, loadAutosave, writeAutosave, type SavedProject } from './lib/idb';
import { playCartoon, type PlayController } from './lib/player';
import { buildProjectFile, readProjectFile } from './lib/projectFile';
import { extensionForMime, microphoneAvailable, startRecording, type LiveRecording } from './lib/recorder';
import { holdFrameCount, projectDuration, remapDelete, remapInsert, remapMove } from './lib/timeline';
import { MAX_FRAMES } from './layout';
import { BUILTIN_SOUNDS, SOUND_CREDIT, builtinById } from './sounds';
import type { Clip, CustomSound, Fps, OnionSettings, PlayMode, ToolName, TrackName } from './types';

const EMPTY_VIEW: DeskView = { frameIds: [], thumbs: [], index: 0, canUndo: false, canRedo: false, empty: true };

function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const storeRef = useRef<FrameStore | null>(null);
  if (!storeRef.current) storeRef.current = new FrameStore();
  const store = storeRef.current;

  const audioRef = useRef<AudioEngine | null>(null);
  if (!audioRef.current) audioRef.current = new AudioEngine();
  const audio = audioRef.current;

  const hostRef = useRef<HTMLDivElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);
  const points = useRef<Point[]>([]);
  const queued = useRef<Point[]>([]);
  const origin = useRef<Point | null>(null);
  const pointerId = useRef<number | null>(null);
  const raf = useRef(0);
  const liveTool = useRef<ToolName>('pencil');
  const downEpoch = useRef(0);
  const shiftKey = useRef(false);
  const pen = useRef(false);
  const playCtrl = useRef<PlayController | null>(null);
  const playToken = useRef(0);
  const recordRef = useRef<LiveRecording | null>(null);
  const saveGen = useRef(0);
  const saveNowRef = useRef<() => Promise<void>>(async () => undefined);

  const [ready, setReady] = useState(false);
  const [rev, setRev] = useState(0);
  const [view, setView] = useState<DeskView>(EMPTY_VIEW);
  const [name, setName] = useState('My Cartoon');
  const [tool, setTool] = useState<ToolName>('pencil');
  const [color, setColor] = useState('#1a1a1a');
  const [size, setSize] = useState(16);
  const [onion, setOnion] = useState<OnionSettings>({ prev: true, next: false, opacity: 0.4 });
  const [fps, setFps] = useState<Fps>(12);
  const [playMode, setPlayMode] = useState<PlayMode>('upto');
  const [playing, setPlaying] = useState(false);
  const [watchIndex, setWatchIndex] = useState<number | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [customSounds, setCustomSounds] = useState<CustomSound[]>([]);
  const [selectedSoundId, setSelectedSoundId] = useState<string>('boing');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [recording, setRecording] = useState(false);
  const [soundsOpen, setSoundsOpen] = useState(true);
  const [status, setStatus] = useState('Opening your desk…');
  const [note, setNote] = useState('');
  const [exportState, setExportState] = useState<null | { phase: string; url?: string; filename?: string }>(null);
  const [confirming, setConfirming] = useState<null | { title: string; text: string; yes: string; run: () => void }>(null);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [exportReady, setExportReady] = useState(false);

  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const sizeRef = useRef(size);
  const playingRef = useRef(playing);
  const nameRef = useRef(name);
  const fpsRef = useRef(fps);
  const onionRef = useRef(onion);
  const playModeRef = useRef(playMode);
  const clipsRef = useRef(clips);
  const customRef = useRef(customSounds);
  const selectedClipRef = useRef(selectedClipId);
  toolRef.current = tool;
  colorRef.current = color;
  sizeRef.current = size;
  playingRef.current = playing;
  nameRef.current = name;
  fpsRef.current = fps;
  onionRef.current = onion;
  playModeRef.current = playMode;
  clipsRef.current = clips;
  customRef.current = customSounds;
  selectedClipRef.current = selectedClipId;

  const actions = useRef({
    togglePlay: () => undefined as void,
    removeClip: (_id: string) => undefined as void,
    undo: () => undefined as void,
    redo: () => undefined as void,
  });

  async function collect(): Promise<SavedProject> {
    await store.flush();
    return {
      version: 1,
      name: nameRef.current,
      fps: fpsRef.current,
      playMode: playModeRef.current,
      onion: onionRef.current,
      currentIndex: store.index,
      frames: store.frames.map((frame) => ({ id: frame.id, png: frame.png, guide: frame.guide })),
      clips: clipsRef.current,
      customSounds: customRef.current,
      savedAt: Date.now(),
    };
  }

  async function saveNow(): Promise<void> {
    const gen = ++saveGen.current;
    try {
      const project = await collect();
      if (gen !== saveGen.current) return;
      await writeAutosave(project);
      if (gen === saveGen.current) setStatus('Saved on this device');
    } catch (error) {
      console.error(error);
      if (gen === saveGen.current) setStatus('Use Save to keep a copy');
    }
  }
  saveNowRef.current = saveNow;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = store.display;
    canvas.className = 'paper-canvas';
    canvas.dataset.testid = 'canvas';
    canvas.style.touchAction = 'none';
    host.appendChild(canvas);
    store.setListener(() => {
      setView(store.view());
      setRev((n) => n + 1);
    });

    let cancel = false;
    void (async () => {
      try {
        const saved = await loadAutosave();
        if (cancel) return;
        if (saved) {
          await store.restore(saved.frames, saved.currentIndex);
          if (cancel) return;
          setName(saved.name || 'My Cartoon');
          setFps(saved.fps);
          setPlayMode(saved.playMode);
          setOnion(saved.onion);
          setClips(saved.clips || []);
          setCustomSounds(saved.customSounds || []);
          store.setOnion(saved.onion);
        } else {
          await store.initNew();
        }
      } catch (error) {
        console.error(error);
        if (!cancel) {
          await store.initNew();
          setNote('Auto-save could not be opened, so this is a fresh sheet of paper.');
        }
      }
      if (!cancel) {
        setReady(true);
        setStatus('Saved on this device');
      }
    })();

    return () => {
      cancel = true;
      canvas.remove();
    };
  }, [store]);

  useEffect(() => {
    if (!ready) return;
    let cancel = false;
    void (async () => {
      const next: Record<string, number> = {};
      for (const sound of BUILTIN_SOUNDS) {
        try {
          next[sound.id] = await audio.loadUrl(sound.id, sound.file);
        } catch (error) {
          console.error(error);
        }
      }
      for (const sound of customRef.current) {
        try {
          next[sound.id] = await audio.loadBlob(sound.id, sound.blob);
        } catch (error) {
          console.error(error);
          next[sound.id] = sound.durationSec;
        }
      }
      if (!cancel) setDurations((prev) => ({ ...prev, ...next }));
    })();
    return () => {
      cancel = true;
    };
  }, [ready, audio]);

  useEffect(() => {
    fetch('/api/health')
      .then((response) => response.json())
      .then((body: { ffmpeg?: boolean }) => setExportReady(!!body.ffmpeg))
      .catch(() => setExportReady(false));
  }, []);

  useEffect(() => {
    if (!ready || playing) return;
    store.setOnion(onion);
  }, [onion, ready, playing, store]);

  useEffect(() => {
    if (!ready) return;
    setStatus('Saving…');
    const timer = window.setTimeout(() => void saveNowRef.current(), 700);
    return () => window.clearTimeout(timer);
  }, [ready, rev, name, fps, playMode, onion, clips, customSounds]);

  useEffect(() => {
    if (!ready) return;
    const onHide = () => {
      if (document.visibilityState === 'hidden') void saveNowRef.current();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, [ready]);

  useEffect(() => {
    const blockGesture = (event: Event) => event.preventDefault();
    const blockPinch = (event: TouchEvent) => {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    };
    document.addEventListener('gesturestart', blockGesture);
    document.addEventListener('touchmove', blockPinch, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('touchmove', blockPinch);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const canvas = store.display;

    const readPoint = (event: PointerEvent): Point => {
      const mapped = canvasPoint(canvas, event.clientX, event.clientY);
      shiftKey.current = event.shiftKey;
      const pressure = event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : 1;
      return { x: mapped.x, y: mapped.y, pressure };
    };

    const paintLive = () => {
      const toolName = liveTool.current;
      const start = origin.current;
      if (!start || points.current.length === 0) return;
      if (toolName === 'pencil' || toolName === 'marker' || toolName === 'eraser') {
        store.paintStroke(points.current, {
          tool: toolName,
          color: colorRef.current,
          size: sizeRef.current,
          pressure: pen.current,
        });
        return;
      }
      if (toolName === 'line' || toolName === 'circle' || toolName === 'rect') {
        const last = points.current[points.current.length - 1];
        store.previewShape(toolName, start.x, start.y, last.x, last.y, colorRef.current, sizeRef.current, shiftKey.current);
      }
    };

    const flush = () => {
      raf.current = 0;
      if (!drawing.current || queued.current.length === 0) return;
      points.current.push(...queued.current);
      queued.current = [];
      paintLive();
    };

    const onDown = (event: PointerEvent) => {
      if (playingRef.current) return;
      if (event.button !== 0 && event.button !== 5) return;
      if (pointerId.current !== null) return;
      if (event.cancelable) event.preventDefault();
      pointerId.current = event.pointerId;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* Pointer capture can fail if the pointer was already released. */
      }
      void audio.resume();
      downEpoch.current = store.epoch;
      pen.current = event.pointerType === 'pen';
      const point = readPoint(event);
      origin.current = point;
      points.current = [point];
      queued.current = [];
      drawing.current = true;
      liveTool.current = event.button === 5 ? 'eraser' : toolRef.current;
      if (liveTool.current === 'pencil' || liveTool.current === 'marker' || liveTool.current === 'eraser') {
        store.beginStroke();
        paintLive();
      }
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId.current || !drawing.current) return;
      const samples = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event];
      for (const sample of samples) queued.current.push(readPoint(sample));
      if (!raf.current) raf.current = requestAnimationFrame(flush);
    };

    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId.current) return;
      pointerId.current = null;
      const wasDrawing = drawing.current;
      drawing.current = false;
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
      if (queued.current.length) {
        points.current.push(...queued.current);
        queued.current = [];
      }
      if (!wasDrawing) return;
      const stale = store.epoch !== downEpoch.current;
      const toolName = liveTool.current;
      const start = origin.current;
      const path = points.current.slice();
      points.current = [];
      origin.current = null;
      if (stale || !start) {
        store.cancelPreview();
        return;
      }
      const last = path[path.length - 1] || start;
      if (toolName === 'fill') {
        if (Math.hypot(last.x - start.x, last.y - start.y) < 14) store.fillAt(start.x, start.y, colorRef.current);
        return;
      }
      if (toolName === 'line' || toolName === 'circle' || toolName === 'rect') {
        if (Math.hypot(last.x - start.x, last.y - start.y) >= 3) {
          store.finishShape(toolName, start.x, start.y, last.x, last.y, colorRef.current, sizeRef.current, shiftKey.current);
        } else store.cancelPreview();
        return;
      }
      store.finishStroke(path.length ? path : [start], {
        tool: toolName,
        color: colorRef.current,
        size: sizeRef.current,
        pressure: pen.current,
      });
    };

    const onMenu = (event: Event) => event.preventDefault();
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('contextmenu', onMenu);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('contextmenu', onMenu);
    };
  }, [ready, store, audio]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.code === 'Space' || event.key === 'a' || event.key === 'A') {
        event.preventDefault();
        actions.current.togglePlay();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (drawing.current) return;
        if (event.shiftKey) actions.current.redo();
        else actions.current.undo();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        actions.current.redo();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedClipRef.current) {
        event.preventDefault();
        actions.current.removeClip(selectedClipRef.current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const sounds = useMemo<SoundChoice[]>(() => {
    const builtin = BUILTIN_SOUNDS.map((sound) => ({
      id: sound.id,
      name: sound.name,
      kind: sound.kind,
      durationSec: durations[sound.id] || (sound.kind === 'music' ? 12 : 0.6),
    }));
    const mine = customSounds.map((sound) => ({
      id: sound.id,
      name: sound.name,
      kind: 'mine' as const,
      durationSec: durations[sound.id] || sound.durationSec || 1,
    }));
    return [...builtin, ...mine];
  }, [customSounds, durations]);

  const frameItems = view.frameIds.map((id, index) => ({ id, thumb: view.thumbs[index] || '' }));
  const activeIndex = playing && watchIndex !== null ? watchIndex : view.index;
  const shownFrames = playMode === 'upto' ? Math.max(1, view.index + 1) : Math.max(1, view.frameIds.length);
  const playSeconds = projectDuration(
    shownFrames,
    fps,
    clips.filter((clip) => clip.startFrame < shownFrames),
  );
  const badge = !ready
    ? 'Getting the paper ready'
    : playing
      ? `Watching · frame ${activeIndex + 1}`
      : `Frame ${view.index + 1} of ${Math.max(1, view.frameIds.length)}`;

  function guardLength(): boolean {
    if (store.frames.length >= MAX_FRAMES) {
      setNote(`This cartoon is full at ${MAX_FRAMES} frames, so an older iPad can keep up.`);
      return false;
    }
    return true;
  }

  async function addFrame() {
    if (!guardLength()) return;
    const at = await store.addFrame();
    if (at < 0) return;
    setClips((list) => list.map((clip) => ({ ...clip, startFrame: remapInsert(clip.startFrame, at) })));
  }

  async function duplicateFrame() {
    if (!guardLength()) return;
    const at = await store.duplicateFrame();
    if (at < 0) return;
    setClips((list) => list.map((clip) => ({ ...clip, startFrame: remapInsert(clip.startFrame, at) })));
  }

  function askDeleteFrame() {
    if (store.frames.length <= 1) return;
    setConfirming({
      title: 'Delete this frame?',
      text: 'The drawing on this sheet of paper will be removed.',
      yes: 'Delete frame',
      run: () => {
        void (async () => {
          const deleted = store.index;
          const result = await store.deleteFrame();
          if (result < 0) return;
          setClips((list) =>
            list.map((clip) => ({ ...clip, startFrame: remapDelete(clip.startFrame, deleted, store.frames.length) })),
          );
        })();
      },
    });
  }

  async function reorder(from: number, to: number) {
    await store.moveFrame(from, to);
    setClips((list) => list.map((clip) => ({ ...clip, startFrame: remapMove(clip.startFrame, from, to) })));
  }

  function addClip(soundId: string, track: TrackName, startFrame: number) {
    const sound = sounds.find((item) => item.id === soundId);
    if (!sound) {
      setNote('Tap a sound first.');
      return;
    }
    const frameCount = Math.max(1, store.frames.length);
    const clip: Clip = {
      id: uid(),
      soundId,
      name: sound.name,
      track,
      startFrame: Math.max(0, Math.min(frameCount - 1, startFrame)),
      durationSec: sound.durationSec || 1,
      volume: track === 'music' ? 0.55 : 0.85,
    };
    setClips((list) => [...list, clip]);
    setSelectedClipId(clip.id);
    setSelectedSoundId(soundId);
  }

  function moveClip(id: string, track: TrackName, startFrame: number) {
    const frameCount = Math.max(1, store.frames.length);
    setClips((list) =>
      list.map((clip) =>
        clip.id === id
          ? { ...clip, track, startFrame: Math.max(0, Math.min(frameCount - 1, startFrame)) }
          : clip,
      ),
    );
  }

  function removeClip(id: string) {
    setClips((list) => list.filter((clip) => clip.id !== id));
    setSelectedClipId((current) => (current === id ? null : current));
  }

  function stopPlay() {
    playToken.current += 1;
    playCtrl.current?.stop();
    playCtrl.current = null;
    playingRef.current = false;
    setPlaying(false);
    setWatchIndex(null);
  }

  async function togglePlay() {
    if (playCtrl.current || playingRef.current) {
      stopPlay();
      return;
    }
    if (!ready) return;
    const token = ++playToken.current;
    playingRef.current = true;
    setPlaying(true);
    setWatchIndex(0);
    audio.stopPreview();
    await audio.resume();
    await store.flush();
    if (playToken.current !== token) return;
    const last = playModeRef.current === 'upto' ? store.index : store.frames.length - 1;
    const range = clipsRef.current.filter((clip) => clip.startFrame <= last);
    const durationSec = projectDuration(last + 1, fpsRef.current, range);
    const controller = playCartoon({
      store,
      audio,
      from: 0,
      to: last,
      fps: fpsRef.current,
      clips: range,
      durationSec,
      onFrame: (index) => {
        if (playToken.current === token) setWatchIndex(index);
      },
    });
    if (playToken.current !== token) {
      controller.stop();
      return;
    }
    playCtrl.current = controller;
    await controller.done;
    if (playToken.current === token) {
      playCtrl.current = null;
      playingRef.current = false;
      setPlaying(false);
      setWatchIndex(null);
    }
  }

  actions.current.togglePlay = () => {
    void togglePlay();
  };
  actions.current.removeClip = removeClip;
  actions.current.undo = () => {
    if (!drawing.current) store.undo();
  };
  actions.current.redo = () => {
    if (!drawing.current) store.redo();
  };

  async function addCustom(label: string, blob: Blob, mime: string) {
    const id = `mine-${uid()}`;
    let durationSec = 1;
    let playable = true;
    try {
      durationSec = await audio.loadBlob(id, blob);
    } catch (error) {
      console.error(error);
      playable = false;
      setNote('That audio could not be previewed in the browser. It can still be placed on the timeline and included in the video.');
    }
    const sound: CustomSound = { id, name: label, mime, blob, durationSec };
    setCustomSounds((list) => [...list, sound]);
    setDurations((map) => ({ ...map, [id]: durationSec }));
    setSelectedSoundId(id);
    setSoundsOpen(true);
    if (playable) audio.preview(id);
  }

  async function toggleRecord() {
    if (recordRef.current) {
      const live = recordRef.current;
      recordRef.current = null;
      setRecording(false);
      try {
        const blob = await live.stop();
        await addCustom(`My sound ${customRef.current.length + 1}`, blob, live.mime);
      } catch (error) {
        console.error(error);
        setNote('The recording did not finish. Try again.');
      }
      return;
    }
    try {
      await audio.resume();
      recordRef.current = await startRecording();
      setRecording(true);
    } catch (error) {
      console.error(error);
      setNote('The microphone was not available. You can still add an MP3 or WAV.');
    }
  }

  async function uploadAudio(file: File) {
    const looksAudio = /audio\/|mpeg|wav|mp3|ogg|mp4/i.test(file.type) || /\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name);
    if (!looksAudio) {
      setNote('Please choose an MP3 or WAV file.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setNote('That file is over 20 MB. Try a shorter sound.');
      return;
    }
    const label = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'My track';
    await addCustom(label, file, file.type || 'audio/mpeg');
  }

  async function saveFile() {
    try {
      const project = await collect();
      const blob = await buildProjectFile(project);
      downloadBlob(blob, `${safeFilename(nameRef.current, 'my-cartoon')}.lighttable.json`);
    } catch (error) {
      console.error(error);
      setNote('Could not save the cartoon file.');
    }
  }

  async function openFile(file: File) {
    try {
      playCtrl.current?.stop();
      setPlaying(false);
      const project = await readProjectFile(file);
      await store.restore(project.frames, project.currentIndex);
      setName(project.name);
      setFps(project.fps);
      setPlayMode(project.playMode);
      setOnion(project.onion);
      store.setOnion(project.onion);
      setClips(project.clips);
      setCustomSounds(project.customSounds);
      setSelectedClipId(null);
      const next: Record<string, number> = {};
      for (const sound of project.customSounds) {
        try {
          next[sound.id] = await audio.loadBlob(sound.id, sound.blob);
        } catch (error) {
          console.error(error);
          next[sound.id] = sound.durationSec;
        }
      }
      setDurations((map) => ({ ...map, ...next }));
      setNote(`Opened “${project.name}”.`);
    } catch (error) {
      console.error(error);
      setNote(error instanceof Error ? error.message : 'Could not open that file.');
    }
  }

  function askNew() {
    setConfirming({
      title: 'Start a new cartoon?',
      text: 'This clears the cartoon on this device. If you saved a file, you can open it again.',
      yes: 'Start new',
      run: () => {
        void (async () => {
          playCtrl.current?.stop();
          setPlaying(false);
          setClips([]);
          setCustomSounds([]);
          setSelectedClipId(null);
          setName('My Cartoon');
          setFps(12);
          setPlayMode('upto');
          const fresh = { prev: true, next: false, opacity: 0.4 };
          setOnion(fresh);
          await clearAutosave();
          await store.initNew();
          store.setOnion(fresh);
        })();
      },
    });
  }

  async function exportVideo() {
    if (exportState) return;
    setExportState({ phase: 'Getting your drawings ready…' });
    try {
      audio.stopPreview();
      await store.flush();
      const duration = projectDuration(store.frames.length, fpsRef.current, clipsRef.current);
      const total = holdFrameCount(store.frames.length, fpsRef.current, duration);
      const jpegs: Blob[] = [];
      for (const frame of store.frames) jpegs.push(await store.flattenFrame(frame.png));
      const exportClips = [];
      for (const clip of clipsRef.current) {
        if (clip.startFrame >= store.frames.length) continue;
        const custom = customRef.current.find((sound) => sound.id === clip.soundId);
        const builtin = builtinById(clip.soundId);
        const item = await clipToExport(
          clip,
          custom
            ? { blob: custom.blob, mime: custom.mime, filename: `${custom.name}.${extensionForMime(custom.mime, custom.name)}` }
            : null,
          builtin?.file ?? null,
        );
        if (item) exportClips.push(item);
      }
      const blob = await requestMp4({
        name: nameRef.current,
        fps: fpsRef.current,
        frames: jpegs,
        holdFrames: Math.max(0, total - store.frames.length),
        clips: exportClips,
        onProgress: (phase, ratio) => {
          if (phase === 'upload' && ratio < 1) setExportState({ phase: `Sending frames… ${Math.round(ratio * 100)}%` });
          else setExportState({ phase: 'Building your 1080p video…' });
        },
      });
      const filename = `${safeFilename(nameRef.current, 'my-cartoon')}.mp4`;
      const url = URL.createObjectURL(blob);
      setExportState({ phase: 'ready', url, filename });
    } catch (error) {
      console.error(error);
      setExportState(null);
      setNote(error instanceof Error ? error.message : 'Could not make the video.');
    }
  }

  function closeExport() {
    setExportState((current) => {
      if (current?.url) URL.revokeObjectURL(current.url);
      return null;
    });
  }

  return (
    <div className="app" data-sounds={durations.boing ? 'ready' : 'loading'} onPointerDown={() => void audio.resume()}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            LT
          </span>
          <div>
            <h1>Light Table</h1>
            <p>1080p cartoon studio</p>
          </div>
        </div>
        <label className="name-field">
          Cartoon name
          <input
            value={name}
            data-testid="cartoon-name"
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="file-actions">
          <button type="button" onClick={askNew}>
            New
          </button>
          <button type="button" data-testid="load-project" onClick={() => projectInput.current?.click()}>
            Open
          </button>
          <button type="button" data-testid="save-project" onClick={() => void saveFile()}>
            Save
          </button>
          <button type="button" className="primary" data-testid="export" onClick={() => void exportVideo()} disabled={!!exportState}>
            Make TV video
          </button>
        </div>
        <div className="status-col">
          <span data-testid="save-status">{status}</span>
          <span className={exportReady ? 'pill ok' : 'pill'} data-testid="export-health">
            {exportReady ? '1080p export ready' : 'Export server offline'}
          </span>
        </div>
        <input
          ref={projectInput}
          className="file"
          data-testid="project-file"
          type="file"
          accept="application/json,.json,.lighttable.json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void openFile(file);
          }}
        />
      </header>

      {note ? (
        <div className="note" role="status" data-testid="note">
          <span>{note}</span>
          <button type="button" onClick={() => setNote('')}>
            OK
          </button>
        </div>
      ) : null}

      <Toolbar
        tool={tool}
        color={color}
        size={size}
        canUndo={view.canUndo && !playing}
        canRedo={view.canRedo && !playing}
        onTool={setTool}
        onColor={setColor}
        onSize={setSize}
        onUndo={() => actions.current.undo()}
        onRedo={() => actions.current.redo()}
        onClear={() =>
          setConfirming({
            title: 'Clear this frame?',
            text: 'The drawing on this frame will be erased. You can undo it afterward.',
            yes: 'Clear frame',
            run: () => store.clearFrame(),
          })
        }
      />

      <Stage hostRef={hostRef} hint={ready && view.empty && !playing} badge={badge} playing={playing} />

      <Dock
        frames={frameItems}
        currentIndex={view.index}
        activeIndex={activeIndex}
        fps={fps}
        playMode={playMode}
        playing={playing}
        onion={onion}
        secondsLabel={`${Math.max(1, view.frameIds.length)} frames · ${playSeconds.toFixed(1)}s`}
        sounds={sounds}
        clips={clips}
        selectedSoundId={selectedSoundId}
        selectedClipId={selectedClipId}
        recording={recording}
        micAvailable={microphoneAvailable()}
        soundsOpen={soundsOpen}
        onToggleSounds={() => setSoundsOpen((open) => !open)}
        onSelectFrame={(index) => {
          if (!playing) void store.select(index);
        }}
        onReorder={(from, to) => void reorder(from, to)}
        onAddFrame={() => void addFrame()}
        onDuplicate={() => void duplicateFrame()}
        onDeleteFrame={askDeleteFrame}
        canDelete={view.frameIds.length > 1 && !playing}
        onPlay={() => void togglePlay()}
        onPlayMode={setPlayMode}
        onFps={setFps}
        onOnion={setOnion}
        onPreview={(id) => audio.preview(id)}
        onSelectSound={setSelectedSoundId}
        onAddClip={addClip}
        onMoveClip={moveClip}
        onSelectClip={setSelectedClipId}
        onVolume={(id, volume) => setClips((list) => list.map((clip) => (clip.id === id ? { ...clip, volume } : clip)))}
        onRemoveClip={removeClip}
        onRecord={() => void toggleRecord()}
        onUpload={(file) => void uploadAudio(file)}
        onCredits={() => setCreditsOpen(true)}
      />

      {confirming ? (
        <div className="scrim">
          <div className="dialog" role="dialog" aria-modal="true" aria-label={confirming.title}>
            <h2>{confirming.title}</h2>
            <p>{confirming.text}</p>
            <div className="dialog-row">
              <button
                type="button"
                className="danger"
                onClick={() => {
                  const run = confirming.run;
                  setConfirming(null);
                  run();
                }}
              >
                {confirming.yes}
              </button>
              <button type="button" onClick={() => setConfirming(null)}>
                Keep it
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {exportState ? (
        <div className="scrim">
          <div className="dialog" role="dialog" aria-modal="true" aria-label="TV video">
            <h2>{exportState.url ? 'Your cartoon is ready' : 'Making the TV video'}</h2>
            {exportState.url ? (
              <>
                <p>This is a 1920×1080 MP4. Tap download, then play it on a TV, computer, or iPad.</p>
                <video data-testid="export-video" src={exportState.url} controls playsInline />
                <div className="dialog-row">
                  <button
                    type="button"
                    className="primary"
                    data-testid="download-mp4"
                    onClick={() => {
                      if (!exportState.url || !exportState.filename) return;
                      downloadBlobFromUrl(exportState.url, exportState.filename);
                    }}
                  >
                    Download MP4
                  </button>
                  <button type="button" onClick={closeExport}>
                    Close
                  </button>
                </div>
              </>
            ) : (
              <p data-testid="export-phase">{exportState.phase}</p>
            )}
          </div>
        </div>
      ) : null}

      {creditsOpen ? (
        <div className="scrim" onMouseDown={() => setCreditsOpen(false)}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Sound credits"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2>Sound credits</h2>
            <p>{SOUND_CREDIT}</p>
            <p>A copy of this note is also saved with the sound files as CREDITS.txt.</p>
            <button type="button" onClick={() => setCreditsOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {!ready ? <div className="boot">Opening your desk…</div> : null}
    </div>
  );
}

function downloadBlobFromUrl(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
