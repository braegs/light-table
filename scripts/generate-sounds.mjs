import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 22050;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'sounds');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seconds(n) {
  return new Float64Array(Math.floor(n * SR));
}

function fadeEdges(out, samples = 180) {
  const n = Math.min(samples, Math.floor(out.length / 2));
  for (let i = 0; i < n; i += 1) {
    const g = i / n;
    out[i] *= g;
    out[out.length - 1 - i] *= g;
  }
}

function normalize(out) {
  for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i]);
  let peak = 0;
  for (let i = 0; i < out.length; i += 1) peak = Math.max(peak, Math.abs(out[i]));
  const gain = peak > 0.0001 ? 0.89 / peak : 1;
  for (let i = 0; i < out.length; i += 1) out[i] *= gain;
  return out;
}

function toWav(samples) {
  const n = samples.length;
  const buffer = Buffer.alloc(44 + n * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + n * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SR, 24);
  buffer.writeUInt32LE(SR * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE((v * 32767) | 0, 44 + i * 2);
  }
  return buffer;
}

function addSweep(out, start, dur, f0, f1, vol) {
  const i0 = Math.floor(start * SR);
  const n = Math.floor(dur * SR);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const idx = i0 + i;
    if (idx < 0 || idx >= out.length) continue;
    const t = i / Math.max(1, n - 1);
    const f = f0 * Math.pow(f1 / f0, t);
    phase += (2 * Math.PI * f) / SR;
    const env = Math.sin(Math.PI * t);
    out[idx] += Math.sin(phase) * env * vol;
  }
}

function boing() {
  const out = seconds(0.9);
  for (const start of [0, 0.28]) {
    const i0 = Math.floor(start * SR);
    let phase = 0;
    const rand = mulberry32(1000 + Math.floor(start * 100));
    for (let i = 0; i0 + i < out.length; i += 1) {
      const t = i / SR;
      const f = 88 + 260 * Math.exp(-t * 6.5);
      phase += (2 * Math.PI * f) / SR;
      const click = t < 0.012 ? (rand() * 2 - 1) * (1 - t / 0.012) * 0.25 : 0;
      out[i0 + i] += Math.sin(phase) * Math.exp(-t * 3.3) * 0.8 + click;
    }
  }
  return out;
}

function pop() {
  const rand = mulberry32(7);
  const out = seconds(0.18);
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SR;
    const f = 160 + 640 * Math.exp(-t * 38);
    phase += (2 * Math.PI * f) / SR;
    out[i] = Math.sin(phase) * Math.exp(-t * 28) * 0.85 + (rand() * 2 - 1) * Math.exp(-t * 55) * 0.35;
  }
  return out;
}

function whoosh() {
  const rand = mulberry32(21);
  const out = seconds(0.72);
  let low = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / (out.length - 1);
    const noise = rand() * 2 - 1;
    const cutoff = t < 0.45 ? 0.04 + t * 0.9 : 0.5 - (t - 0.45) * 0.7;
    const c = Math.max(0.02, Math.min(0.85, cutoff));
    low += (noise - low) * c;
    out[i] = low * Math.sin(Math.PI * t) ** 1.15 * 1.5;
  }
  return out;
}

function bonk() {
  const rand = mulberry32(33);
  const out = seconds(0.34);
  let phase = 0;
  let low = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SR;
    const f = 68 + 110 * Math.exp(-t * 22);
    phase += (2 * Math.PI * f) / SR;
    const noise = rand() * 2 - 1;
    low += (noise - low) * 0.18;
    out[i] = Math.sin(phase) * Math.exp(-t * 12) * 0.95 + low * Math.exp(-t * 32) * 0.55;
  }
  return out;
}

function splash() {
  const rand = mulberry32(44);
  const out = seconds(0.85);
  let low = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SR;
    const noise = rand() * 2 - 1;
    low += (noise - low) * 0.22;
    const gate = t < 0.04 ? t / 0.04 : 1;
    out[i] += low * Math.exp(-t * 3.6) * gate * 1.1;
  }
  for (let b = 0; b < 7; b += 1) {
    addSweep(out, 0.04 + rand() * 0.42, 0.11 + rand() * 0.05, 280 + rand() * 420, 700 + rand() * 500, 0.22);
  }
  return out;
}

function slide() {
  const out = seconds(1.15);
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SR;
    const u = t / 1.15;
    const f = u < 0.55 ? 380 * Math.pow(1680 / 380, u / 0.55) : 1680 * Math.pow(420 / 1680, (u - 0.55) / 0.45);
    phase += (2 * Math.PI * (f + Math.sin(t * 26) * 7)) / SR;
    const env = Math.sin(Math.PI * Math.min(1, u * 1.02));
    out[i] = (Math.sin(phase) + 0.12 * Math.sin(phase * 2)) * env * 0.75;
  }
  return out;
}

function ding() {
  const out = seconds(1.15);
  const partials = [
    [880, 0.62, 1.5],
    [1760, 0.28, 2.2],
    [2637, 0.14, 3.1],
    [3520, 0.06, 4.1],
  ];
  for (const [freq, amp, decay] of partials) {
    let phase = 0;
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SR;
      phase += (2 * Math.PI * freq) / SR;
      out[i] += Math.sin(phase) * Math.exp(-t * decay) * amp;
    }
  }
  return out;
}

function brass(out, freq, start, dur, vol) {
  const i0 = Math.floor(start * SR);
  const n = Math.floor(dur * SR);
  const weights = [1, 0.5, 0.28, 0.14, 0.07];
  const phases = [0, 0, 0, 0, 0];
  for (let i = 0; i < n; i += 1) {
    const idx = i0 + i;
    if (idx >= out.length) break;
    const t = i / SR;
    const env = Math.min(1, t / 0.025) * Math.min(1, (dur - t) / 0.08);
    let s = 0;
    for (let h = 0; h < weights.length; h += 1) {
      phases[h] += (2 * Math.PI * freq * (h + 1)) / SR;
      s += Math.sin(phases[h]) * weights[h];
    }
    out[idx] += (s / 1.99) * env * vol;
  }
}

function tada() {
  const out = seconds(1.7);
  brass(out, 392, 0, 0.28, 0.45);
  brass(out, 523.25, 0.16, 0.32, 0.5);
  brass(out, 659.25, 0.32, 0.4, 0.55);
  brass(out, 783.99, 0.48, 1.15, 0.62);
  brass(out, 1046.5, 0.48, 1.15, 0.28);
  brass(out, 659.25, 0.48, 1.15, 0.22);
  return out;
}

function squeak() {
  const out = seconds(0.34);
  let phase = 0;
  for (let i = 0; i < out.length; i += 1) {
    const t = i / SR;
    const f = 1350 + Math.sin(t * 42) * 260 + t * 700;
    phase += (2 * Math.PI * f) / SR;
    out[i] = Math.sin(phase) * Math.sin(Math.PI * (t / 0.34)) * 0.55;
  }
  return out;
}

function bubble() {
  const out = seconds(0.55);
  addSweep(out, 0.02, 0.18, 320, 760, 0.7);
  addSweep(out, 0.22, 0.2, 280, 820, 0.65);
  addSweep(out, 0.4, 0.12, 360, 640, 0.4);
  return out;
}

function tone(out, freq, start, dur, vol, kind) {
  const i0 = Math.max(0, Math.floor(start * SR));
  const n = Math.floor(dur * SR);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const idx = i0 + i;
    if (idx >= out.length) break;
    const t = i / SR;
    phase += (2 * Math.PI * freq) / SR;
    let s = Math.sin(phase);
    if (kind === 'melody') s = Math.sin(phase) + 0.32 * Math.sin(phase * 2) + 0.1 * Math.sin(phase * 3);
    if (kind === 'bass') s = Math.sin(phase) + 0.18 * Math.sin(phase * 2);
    if (kind === 'pizz') s = Math.sin(phase) * Math.exp(-t * 14);
    const attack = Math.min(1, t / 0.012);
    const release = Math.min(1, Math.max(0, (dur - t) / 0.04));
    const body = kind === 'pizz' ? 1 : Math.exp(-t * (kind === 'bass' ? 2.4 : 3.8));
    out[idx] += s * attack * release * body * vol;
  }
}

function kick(out, start, vol) {
  const i0 = Math.floor(start * SR);
  const n = Math.floor(0.16 * SR);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const idx = i0 + i;
    if (idx >= out.length) break;
    const t = i / SR;
    const f = 48 + 150 * Math.exp(-t * 28);
    phase += (2 * Math.PI * f) / SR;
    out[idx] += Math.sin(phase) * Math.exp(-t * 16) * vol;
  }
}

function hat(out, start, vol, rand) {
  const i0 = Math.floor(start * SR);
  const n = Math.floor(0.045 * SR);
  let low = 0;
  for (let i = 0; i < n; i += 1) {
    const idx = i0 + i;
    if (idx >= out.length) break;
    const t = i / SR;
    const noise = rand() * 2 - 1;
    low += (noise - low) * 0.35;
    out[idx] += (noise - low) * Math.exp(-t * 70) * vol;
  }
}

function snare(out, start, vol, rand) {
  const i0 = Math.floor(start * SR);
  const n = Math.floor(0.12 * SR);
  let low = 0;
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const idx = i0 + i;
    if (idx >= out.length) break;
    const t = i / SR;
    const noise = rand() * 2 - 1;
    low += (noise - low) * 0.45;
    phase += (2 * Math.PI * 180) / SR;
    out[idx] += ((noise - low) * 0.8 + Math.sin(phase) * 0.25) * Math.exp(-t * 22) * vol;
  }
}

function sunny() {
  const bpm = 132;
  const beat = 60 / bpm;
  const out = seconds(8 * 4 * beat + 0.25);
  const pent = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99];
  const roots = [130.81, 98, 110, 87.31, 130.81, 87.31, 98, 130.81];
  const melody = [
    [5, 3, 5, 2, 4, 3, 5, 3],
    [4, 2, 4, 1, 3, 2, 4, 0],
    [5, 5, 8, 5, 7, 5, 4, 3],
    [2, 4, 5, 4, 2, 1, 0, 2],
    [5, 3, 2, 3, 5, 8, 7, 5],
    [4, 4, 3, 2, 1, 2, 4, 3],
    [5, 3, 5, 7, 8, 7, 5, 3],
    [4, 2, 1, 2, 0, 0, 0, 0],
  ];
  const rand = mulberry32(132);
  for (let bar = 0; bar < 8; bar += 1) {
    const barStart = bar * 4 * beat;
    tone(out, roots[bar], barStart, beat * 0.9, 0.34, 'bass');
    tone(out, roots[bar], barStart + beat * 2, beat * 0.9, 0.3, 'bass');
    for (let step = 0; step < 8; step += 1) {
      const when = barStart + step * (beat / 2);
      tone(out, pent[melody[bar][step]], when, beat * 0.42, 0.28, 'melody');
      hat(out, when, step % 2 === 0 ? 0.12 : 0.07, rand);
    }
    kick(out, barStart, 0.55);
    kick(out, barStart + beat * 2, 0.48);
    snare(out, barStart + beat, 0.22, rand);
    snare(out, barStart + beat * 3, 0.22, rand);
  }
  fadeEdges(out);
  return out;
}

function tiptoe() {
  const bpm = 100;
  const beat = 60 / bpm;
  const out = seconds(8 * 4 * beat + 0.3);
  const scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
  const roots = [110, 130.81, 98, 110, 87.31, 98, 110, 110];
  const melody = [
    [0, 3, 4, 3],
    [2, 1, 0, 1],
    [4, 3, 2, 0],
    [1, 2, 4, 3],
    [0, 0, 3, 1],
    [4, 2, 1, 0],
    [3, 4, 7, 4],
    [2, 1, 0, 0],
  ];
  const rand = mulberry32(100);
  for (let bar = 0; bar < 8; bar += 1) {
    const barStart = bar * 4 * beat;
    tone(out, roots[bar], barStart, beat * 1.4, 0.26, 'bass');
    tone(out, roots[bar] * 2, barStart + beat * 2, beat * 0.5, 0.12, 'pizz');
    for (let step = 0; step < 4; step += 1) {
      const when = barStart + step * beat;
      tone(out, scale[melody[bar][step]], when, beat * 0.45, 0.3, 'pizz');
      if (step % 2 === 1) hat(out, when, 0.05, rand);
    }
    kick(out, barStart, 0.22);
  }
  fadeEdges(out);
  return out;
}

const library = [
  ['boing.wav', 'Boing', 'A springy cartoon bounce.', boing],
  ['pop.wav', 'Pop', 'A short bubble pop.', pop],
  ['whoosh.wav', 'Whoosh', 'A rush of air.', whoosh],
  ['bonk.wav', 'Bonk', 'A soft cartoon knock.', bonk],
  ['splash.wav', 'Splash', 'Water with a few bubbles.', splash],
  ['slide-whistle.wav', 'Slide Whistle', 'A rising and falling whistle.', slide],
  ['ding.wav', 'Ding', 'A small bell.', ding],
  ['tada.wav', 'Ta-da', 'A short fanfare.', tada],
  ['squeak.wav', 'Squeak', 'A quick squeak.', squeak],
  ['bubble.wav', 'Bubble', 'Two rising bubbles.', bubble],
  ['sunny-march.wav', 'Sunny March', 'Upbeat cartoon march.', sunny],
  ['tip-toe.wav', 'Tip-Toe', 'A quiet sneaky tune.', tiptoe],
];

await fs.mkdir(outDir, { recursive: true });
const lines = [
  'Light Table sound library',
  'License: CC0 1.0 Universal (public domain dedication)',
  '',
  'These cartoon sound effects and music tracks were originally composed and',
  'synthesized for the Light Table animation studio. They are dedicated to the',
  'public domain under CC0 1.0. They are not recordings of anyone else\'s work.',
  'No attribution is required. You may use them freely in cartoons.',
  '',
  'Files:',
];

for (const [filename, title, about, make] of library) {
  const samples = normalize(make());
  await fs.writeFile(path.join(outDir, filename), toWav(samples));
  const dur = (samples.length / SR).toFixed(2);
  lines.push(`- ${filename} — ${title} (${dur}s). ${about}`);
  console.log(`${filename} ${dur}s`);
}

lines.push('');
await fs.writeFile(path.join(outDir, 'CREDITS.txt'), `${lines.join('\n')}\n`);
console.log(`Wrote ${library.length} sounds to ${outDir}`);
