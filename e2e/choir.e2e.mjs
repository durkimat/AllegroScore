// Choir recipes in the Arrange dialog: lines to voices, and one melody harmonised for four voices.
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

// A one-line tune (ours) in a new score, then a choir version of it.
await p.evaluate(() => {
  __model.newScore('melody', { title: 'Tune', bars: 4, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } });
  const part = __model.doc.score.parts[0].id;
  const r = __core.applyNotation(__model.doc.score, `#allegro 0.2\nm1\n${part}: E5q G5q E5q C5q\nm2\n${part}: D5q F5q E5h\nm3\n${part}: G5q A5q G5q E5q\nm4\n${part}: D5q B4q C5h`, { nextId: __model.nextId, range: { fromMeasure: 0, toMeasure: 3, staves: [{ part, staff: 0 }] } });
  if (r.errors.length) throw new Error(r.errors.join(';'));
  __model.doc.execute({ type: 'batch', commands: r.commands });
});
await p.getByTestId('file-menu').click().then(() => p.getByTestId('file-arrange').click());
await p.getByTestId('arrange-mode-choir').click();
await p.getByTestId('arrange-from').fill('1');
await p.getByTestId('arrange-to').fill('4');
check('one line is offered as a tune to harmonise', /harmoniser writes alto, tenor and bass/.test(await p.getByTestId('choir-recipe').textContent()));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/choir-1-dialog.png' });
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('[data-testid="arrange-notes"]');
check('a new tab holds soprano, alto, tenor and bass', await p.evaluate(() => __model.tabs.length === 2 && __model.doc.score.parts.map((x) => x.instrument).join() === 'soprano,alto,tenor,bass'));
check('the report names the chords and says the theory checks', /harmonised from the tune/.test(await p.getByTestId('arrange-notes').textContent()));
check('every voice has notes and the soprano sings ah', await p.evaluate(() => { const s = __model.doc.score; return s.parts.every((q) => Object.entries(s.measures[0].voices).some(([k, ev]) => k.startsWith(q.id + ':') && ev.some((e) => e.pitches.length))) && Object.values(s.measures[0].voices)[0][0].lyrics[1].text === 'ah'; }));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/choir-2-report.png' });
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('.sheet svg');

// Lines to voices from the Gloria file (many lines: thinned to four).
await p.getByTestId('source-input').setInputFiles('packages/core/fixtures/choir-gloria.musicxml');
await p.waitForFunction(() => __model.tabs.length === 3);
await p.getByTestId('file-menu').click().then(() => p.getByTestId('file-arrange').click());
await p.getByTestId('arrange-mode-choir').click();
await p.getByTestId('arrange-from').fill('1');
await p.getByTestId('arrange-to').fill('4');
const plan = await p.getByTestId('choir-recipe').textContent();
check('several lines are placed on voices, with a note about those left out', /→ Soprano/.test(plan) && /→ Bass/.test(plan) && /left out/.test(plan), plan);
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('[data-testid="arrange-report"]');
check('a fourth tab holds a four-voice choir', await p.evaluate(() => __model.tabs.length === 4 && __model.doc.score.parts.length === 4));
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
