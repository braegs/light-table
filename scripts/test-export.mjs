import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const tmp = '/tmp/lighttable-export-test';
await fs.mkdir(tmp, { recursive: true });

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => {
      out += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      err += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ out, err });
      else reject(new Error(err || out || `${command} exited ${code}`));
    });
  });
}

await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=1920x1080', '-frames:v', '1', path.join(tmp, 'red.jpg')]);
await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=blue:s=1920x1080', '-frames:v', '1', path.join(tmp, 'blue.jpg')]);

const body = new FormData();
body.append(
  'manifest',
  JSON.stringify({
    name: 'Test Cartoon',
    fps: 12,
    holdFrames: 0,
    clips: [{ audioIndex: 0, startFrame: 6, volume: 1 }],
  }),
);
const red = new Blob([await fs.readFile(path.join(tmp, 'red.jpg'))], { type: 'image/jpeg' });
const blue = new Blob([await fs.readFile(path.join(tmp, 'blue.jpg'))], { type: 'image/jpeg' });
for (let i = 0; i < 6; i += 1) body.append('frame', red, 'frame.jpg');
for (let i = 0; i < 6; i += 1) body.append('frame', blue, 'frame.jpg');
body.append('audio', new Blob([await fs.readFile(new URL('../public/sounds/boing.wav', import.meta.url))], { type: 'audio/wav' }), 'boing.wav');

const response = await fetch('http://127.0.0.1:8787/api/export', { method: 'POST', body });
if (!response.ok) {
  console.error(await response.text());
  process.exit(1);
}
const outfile = path.join(tmp, 'cartoon.mp4');
await fs.writeFile(outfile, Buffer.from(await response.arrayBuffer()));

const probe = await run('ffprobe', [
  '-v', 'error',
  '-show_entries', 'stream=codec_name,width,height,sample_rate,channels,profile:format=duration',
  '-of', 'json',
  outfile,
]);
const info = JSON.parse(probe.out);
const video = info.streams.find((stream) => stream.codec_name === 'h264');
const audio = info.streams.find((stream) => stream.codec_name === 'aac');
const duration = Number(info.format.duration);
if (!video || video.width !== 1920 || video.height !== 1080) {
  throw new Error(`Expected 1920x1080 h264, got ${JSON.stringify(video)}`);
}
if (!audio || audio.sample_rate !== '48000') {
  throw new Error(`Expected AAC audio, got ${JSON.stringify(audio)}`);
}
if (duration < 0.9 || duration > 1.15) {
  throw new Error(`Expected about 1s, got ${duration}`);
}

const silence = await run('ffmpeg', ['-i', outfile, '-af', 'silencedetect=noise=-30dB:d=0.05', '-f', 'null', '-']);
const end = /silence_end: ([0-9.]+)/.exec(silence.err);
if (!end) throw new Error(`Expected a leading silence before the boing.\n${silence.err}`);
const silenceEnd = Number(end[1]);
if (silenceEnd < 0.35 || silenceEnd > 0.7) {
  throw new Error(`Boing should start near 0.5s, silence ended at ${silenceEnd}`);
}

const loud = await run('ffmpeg', ['-i', outfile, '-af', 'volumedetect', '-f', 'null', '-']);
const max = /max_volume: ([-\d.]+) dB/.exec(loud.err);
if (!max || Number(max[1]) < -25) throw new Error(`Export audio is too quiet: ${loud.err}`);

console.log(`export ok ${video.width}x${video.height} ${video.codec_name} ${video.profile} + ${audio.codec_name} ${duration.toFixed(3)}s, sound starts at ${silenceEnd.toFixed(3)}s`);
