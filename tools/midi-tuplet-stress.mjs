// How often does MIDI import find tuplets that are there, and invent ones that are not, when the timing is sloppy?
// Run: npx esbuild tools/midi-tuplet-stress.mjs --bundle --platform=node --format=esm --log-level=warning | node --input-type=module
import { createSequentialIds } from '../packages/core/src/ids';
import { parseMidi } from '../packages/core/src/midi-import';

let seed = 1;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
const vl = (n) => { const o = [n & 0x7f]; while ((n >>= 7) > 0) o.unshift((n & 0x7f) | 0x80); return o; };
const DIV = 480; // ticks a quarter
function smf(notes) {
  const ev = [];
  for (const [t, len, n] of notes) ev.push({ t, o: 1, b: [0x90, n, 80] }, { t: t + len, o: 0, b: [0x80, n, 0] });
  ev.sort((a, b) => a.t - b.t || a.o - b.o);
  let last = 0;
  const body = [...ev.flatMap((e) => { const d = e.t - last; last = e.t; return [...vl(d), ...e.b]; }), 0, 0xff, 0x2f, 0];
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, DIV >> 8, DIV & 0xff, 0x4d, 0x54, 0x72, 0x6b, ...[24, 16, 8, 0].map((s) => (body.length >>> s) & 0xff), ...body]);
}
// beat contents, as offsets in file ticks
const KINDS = {
  quarter: [0], eighths: [0, 240], sixteenths: [0, 120, 240, 360], 'dotted-8th+16th': [0, 360],
  triplets: [0, 160, 320], '16th-triplets': [0, 80, 160, 240, 320, 400], quintuplet: [0, 96, 192, 288, 384],
};
const BEATS = 400;
console.log('jitter is the standard deviation of each note start and end, in milliseconds at 100 beats a minute (1 tick = 1.25 ms)');
console.log(['beat written as'.padEnd(18), ...[0, 10, 20, 30].map((ms) => `${ms} ms`.padStart(8))].join(' '));
for (const [kind, offsets] of Object.entries(KINDS)) {
  const row = [];
  for (const ms of [0, 10, 20, 30]) {
    seed = 1234;
    const sd = ms / 1.25;
    const notes = [];
    for (let b = 0; b < BEATS; b++) {
      offsets.forEach((o, i) => {
        const next = offsets[i + 1] ?? DIV;
        const start = Math.max(0, Math.round(b * DIV + o + gauss() * sd));
        const end = Math.max(start + 20, Math.round(b * DIV + next + gauss() * sd) - 5);
        notes.push([start, end - start, 60 + ((b + i) % 12)]);
      });
    }
    const { score } = parseMidi(smf(notes), createSequentialIds());
    // share of beats holding a tuplet note
    let at = 0;
    const marked = new Set();
    for (const m of score.measures) {
      for (const events of Object.values(m.voices)) {
        let t = at;
        for (const e of events) {
          const written = { whole: 3840, half: 1920, quarter: 960, eighth: 480, '16th': 240, '32nd': 120 }[e.duration.base] * (2 - 0.5 ** e.duration.dots);
          const len = e.tuplet ? (written * e.tuplet.normal) / e.tuplet.actual : written;
          if (e.tuplet && e.pitches.length) marked.add(Math.floor(t / 960));
          t += len;
        }
      }
      at += 3840;
    }
    row.push(`${((100 * marked.size) / BEATS).toFixed(0)}%`.padStart(8));
  }
  console.log([kind.padEnd(18), ...row].join(' '));
}
console.log('\nRows that are tuplets should be near 100%; the others near 0%.');
