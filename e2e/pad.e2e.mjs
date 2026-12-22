// Pad refinements: the pulse ("doo" and "wap"), the open voicing and the answer in the tune's rests, chosen in the Arrange for-choir dialog.
import { chromium } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const b = await chromium.launch();
const errs = [];
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });
await p.evaluate(() => {
  __model.newScore('melody', { title: 'Tune', bars: 4, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } });
  const part = __model.doc.score.parts[0].id;
  const r = __core.applyNotation(__model.doc.score, `#allegro 0.2\nm1\n${part}: E5q G5q E5q C5q\nm2\n${part}: D5q F5q Rq Rq\nm3\n${part}: G5q A5q G5q E5q\nm4\n${part}: D5q B4q C5h`, { nextId: __model.nextId, range: { fromMeasure: 0, toMeasure: 3, staves: [{ part, staff: 0 }] } });
  if (r.errors.length) throw new Error(r.errors.join(';'));
  __model.doc.execute({ type: 'batch', commands: r.commands });
  __model.selection = { staves: [{ part, staff: 0 }], fromMeasure: 0, toMeasure: 3 };
});
await p.getByTestId('file-menu').click().then(() => p.getByTestId('file-arrange').click());
await p.getByTestId('arrange-mode-choir').click();
await p.getByTestId('arrange-from').fill('1');
await p.getByTestId('arrange-to').fill('4');
check('the pad choices are hidden until Pad is chosen', (await p.getByTestId('pad-style').count()) === 0);
await p.getByTestId('choir-texture').selectOption('pad');
await p.getByTestId('pad-style').selectOption('doo-wap');
await p.getByTestId('pad-voicing').selectOption('open');
await p.getByTestId('pad-answer').check();
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('[data-testid="arrange-notes"]');
const notes = await p.getByTestId('arrange-notes').textContent();
check('the report names the pulse, the open voicing and the answer', /alternating "doo" and "wap"/.test(notes) && /Open voicing/.test(notes) && /answer on "wap"/.test(notes));
check('the alto sings doo, wap, doo, wap in the first bar', await p.evaluate(() => {
  const s = __model.doc.score; const alto = s.parts[1];
  return (s.measures[0].voices[`${alto.id}:0:1`] ?? []).map((e) => e.lyrics[1]?.text).join() === 'doo,wap,doo,wap';
}));
check('the rest in bar 2 is answered by a "wap"', await p.evaluate(() => {
  const s = __model.doc.score; const alto = s.parts[1];
  return (s.measures[1].voices[`${alto.id}:0:1`] ?? []).some((e) => e.pitches.length && e.lyrics[1]?.text === 'wap');
}));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/pad-1.png' });
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
