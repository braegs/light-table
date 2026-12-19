import { floodFill } from '../src/lib/floodFill.ts';
import { BG_ID, MID_ID, migrateProject } from '../src/lib/migrate.ts';
import { holdFrameCount, outputLength, outputStart, placeClip, projectDuration, remapDelete, remapInsert, remapMove, sourceAtOutput } from '../src/lib/timeline.ts';
import { getInbetweenProvider, phase2Inbetween } from '../src/phase2/inbetween.ts';

let failed = 0;

function check(name: string, cond: boolean): void {
  if (!cond) {
    failed += 1;
    console.error(`FAIL ${name}`);
  } else {
    console.log(`ok ${name}`);
  }
}

function grid(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4);
}

function paint(data: Uint8ClampedArray, width: number, x: number, y: number, rgba: number[]): void {
  const o = (y * width + x) * 4;
  data[o] = rgba[0];
  data[o + 1] = rgba[1];
  data[o + 2] = rgba[2];
  data[o + 3] = rgba[3];
}

function pixel(data: Uint8ClampedArray, width: number, x: number, y: number): number[] {
  const o = (y * width + x) * 4;
  return [data[o], data[o + 1], data[o + 2], data[o + 3]];
}

{
  const width = 8;
  const height = 8;
  const data = grid(width, height);
  for (let x = 2; x <= 5; x += 1) {
    paint(data, width, x, 2, [0, 0, 0, 255]);
    paint(data, width, x, 5, [0, 0, 0, 255]);
  }
  for (let y = 2; y <= 5; y += 1) {
    paint(data, width, 2, y, [0, 0, 0, 255]);
    paint(data, width, 5, y, [0, 0, 0, 255]);
  }
  floodFill(data, width, height, 3, 3, [255, 0, 0, 255], 0);
  check('fill stays inside the outline', pixel(data, width, 3, 3)[0] === 255 && pixel(data, width, 3, 3)[3] === 255);
  check('fill does not leak outside', pixel(data, width, 0, 0)[3] === 0);
  check('outline stays black', pixel(data, width, 2, 2)[0] === 0 && pixel(data, width, 2, 2)[3] === 255);
}

{
  const data = grid(4, 4);
  paint(data, 4, 1, 1, [10, 20, 30, 255]);
  const same = floodFill(data, 4, 4, 1, 1, [10, 20, 30, 255], 0);
  check('fill no-ops on the same color', same === false && pixel(data, 4, 0, 0)[3] === 0);
  check('fill rejects out of bounds', floodFill(data, 4, 4, -1, 0, [1, 2, 3, 255], 0) === false);
}

{
  const paper = grid(3, 3);
  paint(paper, 3, 1, 1, [0, 0, 0, 200]);
  floodFill(paper, 3, 3, 0, 0, [255, 0, 0, 255], 0, true);
  check('smart fill colors empty paper', pixel(paper, 3, 0, 0)[0] === 255 && pixel(paper, 3, 0, 0)[3] === 255);
  check('smart fill leaves opaque ink', pixel(paper, 3, 1, 1)[3] === 200);
}

check('empty cartoon is one frame long at 12fps', Math.abs(projectDuration(1, 12, []) - 1 / 12) < 1e-9);
check(
  'boing extends a short cartoon',
  Math.abs(projectDuration(2, 12, [{ startFrame: 1, durationSec: 0.9 }]) - (1 / 12 + 0.9)) < 1e-9,
);
check(
  'music hold is capped',
  Math.abs(projectDuration(12, 12, [{ startFrame: 0, durationSec: 80 }], 30) - 31) < 1e-9,
);
check('ignored clips outside the range do not extend time', projectDuration(4, 12, [{ startFrame: 4, durationSec: 5 }]) === 4 / 12);
check('hold frames cover the sound', holdFrameCount(2, 12, 1) === 12);

check('reorder keeps a clip on the moved frame', remapMove(2, 2, 0) === 0);
check('reorder shifts a clip between the ends', remapMove(0, 2, 0) === 1);
check('insert shifts later clips', remapInsert(3, 1) === 4 && remapInsert(0, 1) === 0);
check('delete pulls later clips back', remapDelete(3, 1, 4) === 2);
check('delete of the last frame parks its clip on the new last frame', remapDelete(3, 3, 3) === 2);

const ink = new Blob(['ink'], { type: 'image/png' });
const blank = new Blob(['blank'], { type: 'image/png' });
const migrated = migrateProject(
  {
    version: 1,
    name: 'Old',
    fps: 12,
    frames: [{ id: 'a', png: ink, guide: null }],
    clips: [{ id: 'c', soundId: 'boing', name: 'Boing', track: 'sfx', startFrame: 0, durationSec: 0.4, volume: 1 }],
  },
  blank,
);
check('v1 ink lands on midground', !!migrated && migrated.frames[0].draw[MID_ID] === ink);
check('v1 background is held', !!migrated && migrated.layers.find((layer) => layer.id === BG_ID)?.hold === true);
check('holds expand', outputLength([1, 3, 2]) === 6);
check('source of an expanded frame', sourceAtOutput([1, 3, 2], 3) === 1);
check('a clip stays inside a hold', placeClip([4], 0, 2).startFrame === 2 && placeClip([4], 0, 2).offset === 2);
check('output start skips earlier holds', outputStart([2, 3], 1) === 2);

const provider = getInbetweenProvider();
check('phase 2 provider is present and ungated', provider.id === 'xai-grok-inbetween' && provider.isConfigured() === false);
const guide = await provider.createGuide({
  previousOriginal: new Blob(),
  nextOriginal: new Blob(),
  width: 1920,
  height: 1080,
});
check('phase 2 guide is not required', guide === null && phase2Inbetween.isConfigured() === false);

if (failed > 0) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log('all unit checks passed');
