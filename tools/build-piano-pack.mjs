/**
 * Builds the sampled piano pack from the Salamander Grand Piano V3 (Alexander Holm; CC BY 3.0, https://github.com/sfzinstruments/SalamanderGrandPiano).
 * The original is ~750 MB of 48 kHz / 24-bit FLAC; this takes every minor third (A, C, D#, F#) at two velocity layers, converts to
 * 22.05 kHz mono 16-bit WAV, trims the long decay (with a fade) and writes pack.json. About 8 MB. Uses the browser's own audio decoder through
 * Playwright, so no audio tools need installing.
 *
 *   cd e2e && npm install && node ../tools/build-piano-pack.mjs ../packages/app/public/packs/salamander-piano
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = process.argv[2];
if (!out) throw new Error('usage: build-piano-pack.mjs <output directory>');
mkdirSync(out, { recursive: true });
const BASE = 'https://raw.githubusercontent.com/sfzinstruments/SalamanderGrandPiano/master/Samples/';
const LAYERS = [{ v: 5, lo: 1, hi: 78 }, { v: 11, lo: 79, hi: 127 }];
const NAMES = ['A', 'C', 'D#', 'F#'];
const PC = { C: 0, 'D#': 3, 'F#': 6, A: 9 };
const notes = [];
for (let oct = 0; oct <= 8; oct++) for (const n of NAMES) {
  const midi = 12 * (oct + 1) + PC[n];
  if (midi < 21 || midi > 108) continue;
  notes.push({ name: `${n}${oct}`, midi });
}

notes.sort((a, b) => a.midi - b.midi);

const seconds = (midi) => (midi <= 48 ? 4.5 : midi <= 72 ? 3.5 : 2.5);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('about:blank');
const convert = (url, secs) => page.evaluate(async ({ url, secs }) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const bytes = await res.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, 44100);
  const buf = await ctx.decodeAudioData(bytes);
  const rate = 22050;
  const frames = Math.min(Math.floor(secs * rate), Math.floor((buf.duration) * rate));
  const off = new OfflineAudioContext(1, frames, rate);
  const src = off.createBufferSource();
  src.buffer = buf; // decoded stereo is down-mixed to mono by the 1-channel destination
  const fade = off.createGain();
  const fadeLen = Math.min(0.5, frames / rate / 4);
  fade.gain.setValueAtTime(1, 0);
  fade.gain.setValueAtTime(1, frames / rate - fadeLen);
  fade.gain.linearRampToValueAtTime(0, frames / rate);
  src.connect(fade).connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  const pcm = rendered.getChannelData(0);
  // normalise gently so layers stay comparable: scale so the peak is 0.9 of full scale, remembering the factor
  let peak = 0;
  for (const x of pcm) peak = Math.max(peak, Math.abs(x));
  const k = peak > 0 ? 0.9 / peak : 1;
  const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o, s) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); wav.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true);
  w(36, 'data'); wav.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i] * k)) * 32767, true);
  return { wav: Array.from(new Uint8Array(wav.buffer)), peak, frames };
}, { url, secs });

const zones = [];
let total = 0;
for (let i = 0; i < notes.length; i++) {
  const n = notes[i];
  const lo = i === 0 ? 21 : Math.ceil((notes[i - 1].midi + n.midi) / 2) + (((notes[i - 1].midi + n.midi) % 2 === 0) ? 1 : 0);
  const hi = i === notes.length - 1 ? 108 : Math.floor((n.midi + notes[i + 1].midi) / 2);
  const single = n.midi > 96; // the very top does not need two layers: one covers every velocity
  for (const layer of single ? [{ v: 5, lo: 1, hi: 127 }] : LAYERS) {
    const file = `${n.name.replace('#', 's')}-v${layer.v}.wav`;
    process.stdout.write(`${file} `);
    const r = await convert(`${BASE}${encodeURIComponent(n.name)}v${layer.v}.flac`, seconds(n.midi));
    writeFileSync(join(out, file), Buffer.from(r.wav));
    total += r.wav.length;
    zones.push({ file, root: n.midi, lo, hi, loVel: layer.lo, hiVel: layer.hi, /* recorded level relative to the loudest sample, so layers can be balanced */ level: Number(r.peak.toFixed(4)) });
  }
}
const pack = {
  id: 'salamander-piano',
  name: 'Salamander Grand Piano (reduced)',
  sounds: ['piano'],
  release: 0.35,
  licence: {
    name: 'Creative Commons Attribution 3.0',
    url: 'https://creativecommons.org/licenses/by/3.0/',
    credit: 'Salamander Grand Piano V3 by Alexander Holm (Yamaha C5), reduced to 22.05 kHz mono and two velocity layers. https://github.com/sfzinstruments/SalamanderGrandPiano',
  },
  zones,
};
writeFileSync(join(out, 'pack.json'), JSON.stringify(pack, null, 1));
writeFileSync(join(out, 'CREDITS.md'), `# ${pack.name}\n\n${pack.licence.credit}\n\nLicence: ${pack.licence.name} (${pack.licence.url}). Changes: resampled, mixed to mono, trimmed with a fade, level-normalised.\n`);
console.log(`\n${zones.length} samples, ${(total / 1e6).toFixed(1)} MB`);
await browser.close();
