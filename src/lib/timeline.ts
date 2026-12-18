export type TimedClip = {
  startFrame: number;
  durationSec: number;
};

/** Seconds from the first frame through the end of any sound that starts on those frames. */
export function projectDuration(
  frameCount: number,
  fps: number,
  clips: TimedClip[],
  extraCapSec = 30,
): number {
  const safeFps = fps > 0 ? fps : 12;
  const frames = Math.max(1, frameCount);
  const base = frames / safeFps;
  let dur = base;
  for (const clip of clips) {
    if (clip.startFrame < 0 || clip.startFrame >= frames) continue;
    const end = clip.startFrame / safeFps + Math.max(0, clip.durationSec);
    if (end > dur) dur = end;
  }
  return Math.min(dur, base + extraCapSec);
}

export function holdFrameCount(frameCount: number, fps: number, durationSec: number): number {
  const frames = Math.max(1, frameCount);
  const total = Math.max(frames, Math.ceil(durationSec * fps - 1e-4));
  return total;
}

/** Keep soundtrack clips attached to the same drawing when frames move. */
export function remapMove(startFrame: number, from: number, to: number): number {
  if (startFrame === from) return to;
  if (from < to && startFrame > from && startFrame <= to) return startFrame - 1;
  if (from > to && startFrame >= to && startFrame < from) return startFrame + 1;
  return startFrame;
}

export function remapInsert(startFrame: number, at: number): number {
  return startFrame >= at ? startFrame + 1 : startFrame;
}

export function remapDelete(startFrame: number, deleted: number, newCount: number): number {
  let next = startFrame;
  if (startFrame === deleted) next = Math.min(deleted, Math.max(0, newCount - 1));
  else if (startFrame > deleted) next = startFrame - 1;
  if (newCount <= 0) return 0;
  return Math.max(0, Math.min(newCount - 1, next));
}
