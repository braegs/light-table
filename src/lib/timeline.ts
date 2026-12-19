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

export function outputLength(holds: number[]): number {
  let total = 0
  for (const hold of holds) total += Math.max(1, Math.floor(hold) || 1)
  return Math.max(1, total)
}

export function outputStart(holds: number[], index: number): number {
  let total = 0
  const last = Math.max(0, Math.min(index, holds.length))
  for (let i = 0; i < last; i += 1) total += Math.max(1, Math.floor(holds[i]) || 1)
  return total
}

export function sourceAtOutput(holds: number[], output: number): number {
  let cursor = 0
  for (let i = 0; i < holds.length; i += 1) {
    const hold = Math.max(1, Math.floor(holds[i]) || 1)
    if (output < cursor + hold) return i
    cursor += hold
  }
  return Math.max(0, holds.length - 1)
}

export function placeClip(holds: number[], frameIndex: number, offset: number): { offset: number; startFrame: number } {
  const index = Math.max(0, Math.min(frameIndex, Math.max(0, holds.length - 1)))
  const hold = Math.max(1, Math.floor(holds[index]) || 1)
  const safeOffset = Math.max(0, Math.min(hold - 1, Math.floor(offset) || 0))
  return { offset: safeOffset, startFrame: outputStart(holds, index) + safeOffset }
}

export function remapDelete(startFrame: number, deleted: number, newCount: number): number {
  let next = startFrame;
  if (startFrame === deleted) next = Math.min(deleted, Math.max(0, newCount - 1));
  else if (startFrame > deleted) next = startFrame - 1;
  if (newCount <= 0) return 0;
  return Math.max(0, Math.min(newCount - 1, next));
}
