import express from 'express';
import multer from 'multer';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const PORT = Number(process.env.PORT || 8787);
const FPS_OK = new Set([6, 8, 12, 24]);
let resolvedFfmpeg = null;

const app = express();

app.get('/api/health', async (_req, res) => {
  const ffmpeg = await resolveFfmpeg();
  res.json({ ok: Boolean(ffmpeg), ffmpeg: Boolean(ffmpeg), ffmpegSource: ffmpeg?.source || null });
});

app.post('/api/export', async (req, res) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lighttable-'));
  let sent = false;
  const cleanup = async () => {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  };

  try {
    const uploaded = await receive(req, res, dir);
    const manifest = JSON.parse(String(uploaded.body.manifest || '{}'));
    const fps = Number(manifest.fps);
    if (!FPS_OK.has(fps)) {
      res.status(400).json({ error: 'Pick a speed of 6, 8, 12, or 24 frames per second.' });
      await cleanup();
      return;
    }

    const frames = (uploaded.files.frame || []).slice().sort((a, b) => a.filename.localeCompare(b.filename));
    if (frames.length < 1) {
      res.status(400).json({ error: 'Add at least one drawing before making a video.' });
      await cleanup();
      return;
    }
    if (frames.length > 900) {
      res.status(400).json({ error: 'This cartoon is too long to export in one go.' });
      await cleanup();
      return;
    }

    const audioFiles = (uploaded.files.audio || []).slice().sort((a, b) => a.filename.localeCompare(b.filename));
    const clips = Array.isArray(manifest.clips) ? manifest.clips : [];
    const hold = clamp(Math.floor(Number(manifest.holdFrames) || 0), 0, 720);
    if (hold > 0) {
      const last = frames[frames.length - 1];
      for (let extra = 1; extra <= hold; extra += 1) {
        const filename = `frame_${String(frames.length + extra).padStart(4, '0')}.jpg`;
        await fs.copyFile(last.path, path.join(dir, filename));
      }
    }
    const duration = (frames.length + hold) / fps;
    const ffmpeg = await resolveFfmpeg();
    if (!ffmpeg) {
      res.status(500).json({
        error: 'The video maker is not ready. Close the studio, run npm install, then start it again.',
      });
      await cleanup();
      return;
    }
    const args = buildFfmpegArgs({ dir, fps, duration, audioFiles, clips });
    await run(ffmpeg.command, args);

    const outfile = path.join(dir, 'cartoon.mp4');
    const filename = safeName(manifest.name);
    sent = true;
    res.download(outfile, `${filename}.mp4`, async () => {
      await cleanup();
    });
  } catch (error) {
    console.error(error);
    if (!sent && !res.headersSent) {
      const detail = error instanceof Error ? error.message : 'Export failed';
      res.status(500).json({
        error: 'The video maker had a problem. Try again in a moment.',
        detail: detail.slice(-800),
      });
    }
    if (!sent) await cleanup();
  }
});

const distReady = await exists(dist);
if (distReady) {
  app.use(express.static(dist, { index: 'index.html', fallthrough: true }));
  app.get(/^(?!\/api\/).*/, (req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(dist, 'index.html'), (error) => {
      if (error) next();
    });
  });
}

const ffmpegReady = await resolveFfmpeg();
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Light Table server on http://127.0.0.1:${PORT}`);
  console.log(
    ffmpegReady
      ? `1080p export is using ${ffmpegReady.source} ffmpeg.`
      : '1080p export is unavailable until npm install finishes (it includes ffmpeg).',
  );
});

function receive(req, res, dir) {
  const counts = { frame: 0, audio: 0 };
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, dir),
      filename: (_req, file, cb) => {
        if (file.fieldname === 'frame') {
          counts.frame += 1;
          cb(null, `frame_${String(counts.frame).padStart(4, '0')}.jpg`);
          return;
        }
        counts.audio += 1;
        cb(null, `audio_${String(counts.audio).padStart(2, '0')}.${safeExt(file.originalname)}`);
      },
    }),
    limits: { fileSize: 30 * 1024 * 1024, files: 980 },
  }).fields([
    { name: 'frame', maxCount: 900 },
    { name: 'audio', maxCount: 64 },
  ]);

  return new Promise((resolve, reject) => {
    upload(req, res, (error) => {
      if (error) reject(error);
      else resolve({ body: req.body, files: req.files || {} });
    });
  });
}

function buildFfmpegArgs({ dir, fps, duration, audioFiles, clips }) {
  const args = [
    '-y',
    '-framerate', String(fps),
    '-start_number', '1',
    '-i', path.join(dir, 'frame_%04d.jpg'),
  ];

  const used = [];
  for (const clip of clips) {
    const index = Number(clip.audioIndex);
    const file = audioFiles[index];
    if (!file) continue;
    const startFrame = Math.max(0, Math.floor(Number(clip.startFrame) || 0));
    const volume = clamp(Number(clip.volume), 0, 1);
    if (startFrame / fps >= duration) continue;
    args.push('-i', file.path);
    used.push({ input: used.length + 1, delayMs: Math.round((startFrame / fps) * 1000), volume });
  }

  let audioInput = null;
  if (used.length === 0) {
    args.push('-f', 'lavfi', '-t', duration.toFixed(3), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
    audioInput = used.length + 1;
  }

  const filter = [];
  filter.push('[0:v]scale=1920:1080:in_range=pc:out_range=tv:flags=lanczos,format=yuv420p,setsar=1[v]');

  if (used.length === 0) {
    filter.push(`[${audioInput}:a]aformat=sample_fmts=fltp:channel_layouts=stereo:sample_rates=48000[aout]`);
  } else {
    const labels = [];
    for (const clip of used) {
      const label = `a${clip.input}`;
      filter.push(
        `[${clip.input}:a]aformat=sample_fmts=fltp:channel_layouts=stereo:sample_rates=48000,volume=${clip.volume.toFixed(3)},adelay=${clip.delayMs}|${clip.delayMs}[${label}]`,
      );
      labels.push(`[${label}]`);
    }
    if (labels.length === 1) {
      filter.push(`${labels[0]}alimiter=limit=0.95:level=false[aout]`);
    } else {
      filter.push(
        `${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest:dropout_transition=0,alimiter=limit=0.95:level=false[aout]`,
      );
    }
  }

  args.push(
    '-filter_complex', filter.join(';'),
    '-map', '[v]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level:v', '4.0',
    '-pix_fmt', 'yuv420p',
    '-crf', '18',
    '-preset', 'veryfast',
    '-r', String(fps),
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-ac', '2',
    '-t', duration.toFixed(3),
    '-movflags', '+faststart',
    path.join(dir, 'cartoon.mp4'),
  );
  return args;
}

function bundledFfmpegPath() {
  try {
    const bundled = require('ffmpeg-static');
    return typeof bundled === 'string' && bundled.length > 0 ? bundled : null;
  } catch {
    return null;
  }
}

async function resolveFfmpeg() {
  if (resolvedFfmpeg) return resolvedFfmpeg;
  const candidates = [];
  if (process.env.FFMPEG_PATH) candidates.push({ command: process.env.FFMPEG_PATH, source: 'custom' });
  const bundled = bundledFfmpegPath();
  if (bundled) candidates.push({ command: bundled, source: 'bundled' });
  candidates.push({ command: 'ffmpeg', source: 'system' });
  for (const candidate of candidates) {
    if (await commandOk(candidate.command, ['-version'])) {
      resolvedFfmpeg = candidate;
      return candidate;
    }
  }
  return null;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 20000) stderr = stderr.slice(-12000);
    });
    child.on('error', (error) => reject(error));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `${command} exited ${code}`));
    });
  });
}

function commandOk(command, args) {
  return run(command, args).then(
    () => true,
    () => false,
  );
}

function safeExt(name = '') {
  const ext = path.extname(name).toLowerCase().replace('.', '');
  const ok = new Set(['wav', 'mp3', 'ogg', 'm4a', 'mp4', 'webm', 'aac', 'caf', 'flac', 'bin', 'jpg', 'jpeg']);
  return ok.has(ext) ? ext : 'bin';
}

function safeName(name) {
  const cleaned = String(name || 'my-cartoon').replace(/[^a-z0-9-_ ]/gi, '').trim().slice(0, 60);
  return cleaned || 'my-cartoon';
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function exists(target) {
  return fs.stat(target).then(
    () => true,
    () => false,
  );
}
