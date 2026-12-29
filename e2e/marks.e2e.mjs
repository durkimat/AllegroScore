// Octave lines, glissando, cue notes, stem and beam choices: set from the app, drawn on the score, and respected when entering notes.
import { chromium } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });
const ids = await p.evaluate(() => {
  __model.newScore('melody', { title: 'Marks', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } });
  const part = __model.doc.score.parts[0].id;
  const r = __core.applyNotation(__model.doc.score, `#allegro 0.2\nm1\n${part}: C5e D5e E5e F5e G5h\nm2\n${part}: A5h B5h`, { nextId: __model.nextId, range: { fromMeasure: 0, toMeasure: 1, staves: [{ part, staff: 0 }] } });
  if (r.errors.length) throw new Error(r.errors.join(';'));
  __model.doc.execute({ type: 'batch', commands: r.commands });
  return __model.doc.score.measures.flatMap((m) => Object.values(m.voices).flat()).map((e) => e.id);
});
const run = async (id, command) => {
  await p.evaluate((i) => __model.selectEvent(i), id);
  await p.keyboard.press('Control+k');
  await p.getByTestId('command-input').fill(command);
  await p.keyboard.press('Enter');
};
await run(ids[0], 'stem down');
await run(ids[2], 'no beam');
await run(ids[3], 'cue note');
await run(ids[4], 'glissando');
await run(ids[5], '8va line');
await p.waitForTimeout(1500);
const markup = await p.locator('.sheet svg').first().evaluate((e) => e.outerHTML);
check('the octave line and the glissando are drawn', /class="octave/.test(markup) && /class="gliss/.test(markup));
const set = await p.evaluate((i) => i.map((id) => { const e = __core.locateEvent(__model.doc.score, id).event; return [e.stem, e.beam, e.cue, e.gliss, e.ottava, e.ottavaStop].filter(Boolean).join(); }), ids);
check('each command set its mark', set[0] === 'down' && set[2] === 'none' && set[3] === 'true' && set[4] === 'true' && set[5] === '8va,true', JSON.stringify(set));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/marks-1.png' });
// under the 8va, clicking where the note is drawn gives the pitch that sounds, an octave up
const before = await p.evaluate((i) => __core.toMidi(__core.locateEvent(__model.doc.score, i).event.pitches[0]), ids[5]);
const at = await p.locator(`[id="${ids[5]}"] .notehead`).boundingBox();
await p.evaluate(() => { __model.setTool('select'); __model.setEntryDuration('half'); });
await p.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
await p.waitForTimeout(600);
const after = await p.evaluate(() => __core.toMidi(Object.values(__model.doc.score.measures[1].voices)[0][0].pitches[0]));
check('clicking under an octave line writes the note that was clicked, sounding an octave higher', after === before, `${before} -> ${after}`);
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await b.close();
