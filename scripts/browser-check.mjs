import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const base = process.env.STUDIO_URL || 'http://127.0.0.1:8787';
const artifacts = '/opt/cursor/artifacts';
await fs.mkdir(artifacts, { recursive: true });
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lighttable-chrome-'));

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  userDataDir: profile,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

async function shot(name) {
  const file = path.join(artifacts, name);
  await page.screenshot({ path: file });
  return file;
}

try {
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(base, { waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-testid="canvas"]');
  await page.waitForSelector('.boot', { hidden: true, timeout: 15000 });
  await page.waitForSelector('[data-sounds="ready"]', { timeout: 15000 });

  const canvas = await page.$('[data-testid="canvas"]');
  const box = await canvas.boundingBox();
  if (!box || box.width < 200 || box.height < 100) throw new Error(`Canvas is too small: ${JSON.stringify(box)}`);

  await page.click('[data-testid="size-28"]');
  await page.click('[data-testid="tool-circle"]');
  await drag(page, box.x + box.width * 0.38, box.y + box.height * 0.46, box.x + box.width * 0.56, box.y + box.height * 0.46);
  await page.click('[data-testid="tool-pencil"]');
  await drag(page, box.x + box.width * 0.44, box.y + box.height * 0.42, box.x + box.width * 0.47, box.y + box.height * 0.42);
  await drag(page, box.x + box.width * 0.5, box.y + box.height * 0.42, box.x + box.width * 0.53, box.y + box.height * 0.42);
  await drag(page, box.x + box.width * 0.44, box.y + box.height * 0.54, box.x + box.width * 0.53, box.y + box.height * 0.58);

  await page.waitForFunction(() => !document.querySelector('.hint'));
  const drawn = await countInk();
  if (drawn.colored < 80) throw new Error(`Drawing did not show up: ${JSON.stringify(drawn)}`);

  await page.click('[data-testid="add-frame"]');
  await page.waitForFunction(() => (document.querySelector('[data-testid="frame-readout"]')?.textContent || '').includes('Frame 2'));
  const ghost = await countInk();
  if (ghost.blueish < 40) throw new Error(`Onion skin ghost is missing: ${JSON.stringify(ghost)}`);

  await page.click('[data-testid="color-red"]');
  await drag(page, box.x + box.width * 0.62, box.y + box.height * 0.35, box.x + box.width * 0.62, box.y + box.height * 0.7);
  const posed = await countInk();
  if (posed.reddish < 20) throw new Error(`New pose was not drawn over the ghost: ${JSON.stringify(posed)}`);

  await page.click('[data-testid="sound-boing"]');
  await page.click('[data-testid="add-sfx"]');
  await page.waitForSelector('[data-testid="clip"][data-sound="boing"]');

  const chip = await page.$('[data-testid="sound-pop"]');
  const track = await page.$('[data-testid="track-sfx"]');
  const chipBox = await chip.boundingBox();
  const trackBox = await track.boundingBox();
  await drag(page, chipBox.x + chipBox.width / 2, chipBox.y + chipBox.height / 2, trackBox.x + 180, trackBox.y + trackBox.height / 2);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="clip"]').length >= 2);

  const client = await page.createCDPSession();
  await touchDrag(client, box.x + box.width * 0.2, box.y + box.height * 0.75, box.x + box.width * 0.35, box.y + box.height * 0.75);
  const afterTouch = await countInk();
  if (afterTouch.colored <= posed.colored) throw new Error('Touch drawing did not add ink');

  await page.evaluate(() => {
    document.querySelector('.app')?.scrollTo(0, 0);
    document.querySelector('.toolbar')?.scrollTo(0, 0);
  });
  const layout = await page.evaluate(() => {
    const height = window.innerHeight;
    return ['paper', 'filmstrip', 'sound-bin', 'track-sfx', 'track-music', 'play', 'onion-prev'].map((id) => {
      const rect = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      return {
        id,
        top: Math.round(rect?.top || 0),
        bottom: Math.round(rect?.bottom || 0),
        visible: !!rect && rect.top >= -2 && rect.bottom <= height + 2 && rect.width > 0,
      };
    });
  });
  console.log(JSON.stringify(layout, null, 2));
  const hidden = layout.filter((item) => !item.visible).map((item) => item.id);
  if (hidden.length) throw new Error(`These controls are outside the desktop view: ${hidden.join(', ')}`);
  await page.evaluate(() => document.querySelector('.toolbar')?.scrollTo(0, 0));
  const palette = await page.evaluate(() => {
    const height = window.innerHeight;
    return [...document.querySelectorAll('.swatch')].map((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.top >= -2 && rect.bottom <= height + 2;
    });
  });
  if (palette.length < 12 || palette.some((visible) => !visible)) {
    throw new Error(`Palette is clipped: ${palette.filter(Boolean).length}/${palette.length} swatches on screen`);
  }

  await shot('light-table-desk.png');

  await page.setViewport({ width: 1024, height: 768, deviceScaleFactor: 1 });
  await new Promise((resolve) => setTimeout(resolve, 250));
  await page.evaluate(() => document.querySelector('.app')?.scrollTo(0, 0));
  const ipad = await page.evaluate(() => {
    const paper = document.querySelector('[data-testid="paper"]')?.getBoundingClientRect();
    const pencil = document.querySelector('[data-testid="tool-pencil"]')?.getBoundingClientRect();
    const height = window.innerHeight;
    const visible = (id) => {
      const rect = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      return !!rect && rect.bottom <= height + 2 && rect.top >= -2 && rect.height > 20;
    };
    return {
      paperHeight: Math.round(paper?.height || 0),
      paperVisible: !!paper && paper.top >= -2 && paper.bottom <= height + 2 && paper.height >= 180,
      toolsClearOfPaper: !!pencil && !!paper && pencil.top >= 0 && pencil.bottom <= paper.top + 2,
      play: visible('play'),
      onion: visible('onion-prev'),
    };
  });
  console.log('ipad', JSON.stringify(ipad));
  if (!ipad.paperVisible || !ipad.play || !ipad.onion || !ipad.toolsClearOfPaper) {
    throw new Error(`iPad layout is not usable: ${JSON.stringify(ipad)}`);
  }
  await shot('light-table-ipad-canvas.png');
  await page.evaluate(() => document.querySelector('[data-testid="filmstrip"]')?.scrollIntoView({ block: 'center' }));
  const filmstrip = await page.evaluate(() => {
    const rect = document.querySelector('[data-testid="filmstrip"]')?.getBoundingClientRect();
    return !!rect && rect.height > 40 && rect.top < window.innerHeight && rect.bottom > 0;
  });
  if (!filmstrip) throw new Error('Filmstrip cannot be reached on the iPad layout');
  await shot('light-table-ipad-timeline.png');
  await page.evaluate(() => document.querySelector('.app')?.scrollTo(0, 0));
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });

  await page.click('[data-testid="fps-6"]');
  await page.keyboard.press('a');
  await page.waitForFunction(() => (document.querySelector('[data-testid="frame-readout"]')?.textContent || '').includes('Watching'), { timeout: 4000 });
  await page.waitForFunction(() => (document.querySelector('[data-testid="frame-readout"]')?.textContent || '').includes('Frame'), { timeout: 8000 });

  await page.click('[data-testid="record"]');
  await new Promise((resolve) => setTimeout(resolve, 700));
  await page.click('[data-testid="record"]');
  await page.waitForSelector('[data-testid^="sound-mine"]', { timeout: 8000 });

  await page.waitForFunction(() => (document.querySelector('[data-testid="save-status"]')?.textContent || '').includes('Saved'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.boot', { hidden: true });
  await page.waitForFunction(() => (document.querySelector('[data-testid="frame-readout"]')?.textContent || '').includes('of 2'));
  await page.waitForSelector('[data-testid="clip"]');

  await page.click('[data-testid="export"]');
  await page.waitForSelector('[data-testid="export-video"]', { timeout: 30000 });
  const dims = await page.$eval('[data-testid="export-video"]', (video) => {
    const element = video;
    return new Promise((resolve) => {
      const done = () => resolve({ width: element.videoWidth, height: element.videoHeight });
      if (element.videoWidth > 0) done();
      else element.addEventListener('loadedmetadata', done, { once: true });
    });
  });
  if (dims.width !== 1920 || dims.height !== 1080) throw new Error(`Export preview is ${dims.width}x${dims.height}`);
  await shot('light-table-export-ready.png');

  const realErrors = errors.filter((line) => !/favicon|Download the React DevTools/i.test(line));
  if (realErrors.length) throw new Error(realErrors.join('\n'));
  console.log('browser check passed', dims);
} catch (error) {
  await shot('light-table-failure.png').catch(() => undefined);
  console.error(error);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  await fs.rm(profile, { recursive: true, force: true }).catch(() => undefined);
}

async function countInk() {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="canvas"]');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let colored = 0;
    let blueish = 0;
    let reddish = 0;
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r < 248 || g < 248 || b < 248) colored += 1;
      if (b > r + 10 && b > g + 5 && b < 250) blueish += 1;
      if (r > b + 25 && r > g && r > 80) reddish += 1;
    }
    return { colored, blueish, reddish };
  });
}

async function drag(target, x1, y1, x2, y2) {
  await target.mouse.move(x1, y1);
  await target.mouse.down();
  await target.mouse.move(x2, y2, { steps: 18 });
  await target.mouse.up();
}

async function touchDrag(client, x1, y1, x2, y2) {
  const point = (x, y) => [{ x, y, id: 0, radiusX: 2, radiusY: 2, force: 0.7 }];
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(x1, y1) });
  for (let step = 1; step <= 8; step += 1) {
    const x = x1 + ((x2 - x1) * step) / 8;
    const y = y1 + ((y2 - y1) * step) / 8;
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x, y) });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
