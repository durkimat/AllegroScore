// Drums from a MIDI file: the drum channel opens as a drum kit part on a percussion staff, with a drawn note for each hit.
import { chromium } from './browser.mjs';
import { writeFileSync } from 'node:fs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
// a one-bar rock beat (division 480): bass drum on 1 and 3, snare on 2 and 4, closed hat on every eighth
const vl = (n) => { const o = [n & 0x7f]; while ((n >>= 7) > 0) o.unshift((n & 0x7f) | 0x80); return o; };
const hits = [];
for (let i = 0; i < 8; i++) { const t = i * 240; hits.push([t, 42]); if (i % 4 === 0) hits.push([t, 36]); if (i % 4 === 2) hits.push([t, 38]); }
const ev = [];
let last = 0;
for (const [t, n] of hits.sort((a, b) => a[0] - b[0])) { ev.push([t - last, 0x99, n, 90]); ev.push([0, 0x89, n, 0]); last = t; }
const body = [...ev.flatMap(([d, ...b]) => [...vl(d), ...b]), ...vl(1920 - last), 0xff, 0x2f, 0];
const bytes = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, body.length >> 8, body.length & 0xff, ...body]);
writeFileSync('/tmp/rock-beat.mid', bytes);
const b = await chromium.launch();
const errs = [];
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });
await p.getByTestId('file-input').setInputFiles('/tmp/rock-beat.mid');
await p.waitForTimeout(3000);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/drums-1.png' });
const info = await p.evaluate(() => {
  const s = __model.doc.score;
  const part = s.parts.find((x) => x.sound === 'drums');
  const evs = part ? s.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.pitches.length) : [];
  return { drums: Boolean(part), clef: part?.staves[0].clef, hits: evs.length, notes: __core.writeMusicXml(s) .includes('<unpitched>') };
});
check('the drum channel opened as a drum kit part on a percussion staff', info.drums && info.clef === 'percussion');
check('hands and feet are separate voices: 8 notes for the hands, 2 bass drum notes for the feet', info.hits === 10, `hits=${info.hits}`);
check('the file saves the hits as unpitched percussion', info.notes);
check('the page draws the notes of the bar', (await p.locator('.sheet svg .note').count()) >= 8, `${await p.locator('.sheet svg .note').count()} notes drawn`);
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
