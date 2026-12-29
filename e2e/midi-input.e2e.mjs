// Playing notes in from a MIDI keyboard (the browser's MIDI access is replaced by a pretend keyboard).
import { chromium, tools } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.addInitScript(() => {
  const input = { name: 'Pretend keys', onmidimessage: null };
  window.__keys = (notes, at) => { for (const n of notes) input.onmidimessage?.({ data: new Uint8Array([0x90, n, 80]), timeStamp: at }); };
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs: new Map([['1', input]]), onstatechange: null }) });
});
const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });
await p.evaluate(() => { __model.newScore('melody', { title: 'Played', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths: -1, mode: 'major' } }); });
await tools(p, 'marks');
await p.getByRole('button', { name: /Use a MIDI keyboard/ }).click();
await p.waitForFunction(() => __model.midiInputOn);
await p.evaluate(() => { __keys([65], 1000); __keys([70], 2000); __keys([60, 64, 67], 3000); });
const read = () => p.evaluate(() => Object.values(__model.doc.score.measures[0].voices).flat().filter((e) => e.pitches.length).map((e) => e.pitches.map((x) => x.step + (x.alter === -1 ? 'b' : x.alter === 1 ? '#' : '') + x.octave).join('+')).join(' '));
check('single keys write notes spelled for the key (B flat in F major)', (await read()).startsWith('F4 Bb4'), await read());
check('keys struck together make one chord', (await read()) === 'F4 Bb4 C4+E4+G4', await read());
// a transposing instrument: the key played is the pitch heard
await p.evaluate(() => { __model.newScore('melody', { title: 'Clarinet', bars: 1, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }); __model.setInstrument(__model.doc.score.parts[0].id, 'clarinet'); __keys([60], 9000); });
const sounding = await p.evaluate(() => __core.toMidi(Object.values(__model.doc.score.measures[0].voices).flat().find((e) => e.pitches.length).pitches[0]));
check('on a transposing instrument the note sounds as the key played', sounding === 60, `${sounding}`);
await p.getByRole('button', { name: /Use a MIDI keyboard/ }).click();
await p.evaluate(() => __keys([72], 20000));
check('switched off, keys write nothing', (await p.evaluate(() => Object.values(__model.doc.score.measures[0].voices).flat().filter((e) => e.pitches.length).length)) === 1);
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await b.close();
