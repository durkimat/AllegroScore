// Triplets in a MIDI file: eighth triplets in the first half of the bar and quarter-note triplets in the second half become tuplets on the page.
import { chromium } from './browser.mjs';
import { writeFileSync } from 'node:fs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const vl = (n) => { const o = [n & 0x7f]; while ((n >>= 7) > 0) o.unshift((n & 0x7f) | 0x80); return o; };
// division 480: bar of 4/4 = 1920 ticks. beats 1-2: six eighth triplets (160 each); beats 3-4: three quarter triplets (320 each)
const notes = [];
const pitches = [67, 69, 71, 72, 71, 69, 67, 71, 74];
for (let i = 0; i < 6; i++) notes.push([i * 160, 150, pitches[i]]);
for (let i = 0; i < 3; i++) notes.push([960 + i * 320, 300, pitches[6 + i]]);
const ev = [];
for (const [t, len, n] of notes) { ev.push({ t, b: [0x90, n, 80] }, { t: t + len, b: [0x80, n, 0] }); }
ev.sort((a, b) => a.t - b.t);
let last = 0;
const body = [...ev.flatMap((e) => { const d = e.t - last; last = e.t; return [...vl(d), ...e.b]; }), ...vl(1920 - last), 0xff, 0x2f, 0];
writeFileSync('/tmp/triplets.mid', Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, body.length >> 8, body.length & 0xff, ...body]));
const b = await chromium.launch();
const errs = [];
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });
await p.getByTestId('file-input').setInputFiles('/tmp/triplets.mid');
await p.waitForTimeout(3000);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/triplets-1.png' });
const info = await p.evaluate(() => {
  const s = __model.doc.score;
  const evs = s.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.pitches.length);
  return { n: evs.length, tup: evs.filter((e) => e.tuplet).length, bases: evs.map((e) => e.duration.base).join(','), problems: __core.validateScore(s).length };
});
check('all nine notes are tuplet notes', info.n === 9 && info.tup === 9, JSON.stringify(info));
check('six eighths and three quarters', info.bases === 'eighth,eighth,eighth,eighth,eighth,eighth,quarter,quarter,quarter', info.bases);
check('the score is valid', info.problems === 0);
check('the page draws tuplet brackets or numbers', (await p.locator('.sheet svg .tuplet, .sheet svg .tupletNum').count()) >= 3, `${await p.locator('.sheet svg .tuplet, .sheet svg .tupletNum').count()} found`);
check('no page errors', errs.length === 0, errs.join(' | '));
// a second bar: a quintuplet in beat 1, sixteenth triplets in beat 2, then a drum part with hi-hat triplets
const smf = (events) => { const body = [...events.flatMap(([d, ...x]) => [...vl(d), ...x]), 0, 0xff, 0x2f, 0]; return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, body.length >> 8, body.length & 0xff, ...body]); };
const timed = [];
[0, 1, 2, 3, 4].forEach((i) => timed.push([i * 96, 90, 60 + i * 2, 0]));
[0, 1, 2, 3, 4, 5].forEach((i) => timed.push([480 + i * 80, 70, 72 - i, 0]));
timed.push([960, 960, 67, 0]);
[0, 1, 2].forEach((i) => timed.push([i * 160, 1, 42, 9]));
timed.push([480, 1, 38, 9], [960, 1, 36, 9], [1440, 1, 38, 9]);
const evs = [];
for (const [t, len, n, ch] of timed) evs.push({ t, b: [0x90 | ch, n, 80] }, { t: t + len, b: [0x80 | ch, n, 0] });
evs.sort((x, y) => x.t - y.t);
let prev = 0;
writeFileSync('/tmp/tuplets2.mid', smf(evs.map((e) => { const d = e.t - prev; prev = e.t; return [d, ...e.b]; })));
await p.getByTestId('file-input').setInputFiles('/tmp/tuplets2.mid');
await p.waitForTimeout(3000);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/triplets-2.png' });
const two = await p.evaluate(() => {
  const s = __model.doc.score;
  const kinds = (part) => s.measures.flatMap((m) => Object.entries(m.voices).filter(([k]) => k.startsWith(part.id + ':')).flatMap(([, v]) => v)).filter((e) => e.pitches.length && e.tuplet).map((e) => e.tuplet.actual + ':' + e.tuplet.normal);
  return { parts: s.parts.length, melody: kinds(s.parts[0]).join(','), drums: kinds(s.parts[1]).join(','), problems: __core.validateScore(s).length };
});
check('the melody has five 5:4 notes and six 3:2 notes', two.melody === '5:4,5:4,5:4,5:4,5:4,3:2,3:2,3:2,3:2,3:2,3:2', two.melody);
check('the hi-hat triplet is found in the drum part', two.drums === '3:2,3:2,3:2', two.drums);
check('the second score is valid', two.problems === 0 && two.parts === 2);
check('no page errors (second file)', errs.length === 0, errs.join(' | '));
await b.close();
