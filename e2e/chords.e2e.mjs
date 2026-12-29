// Chord symbols: the Chords dialog, drawing above the staff, transposition, and the choir recipe following them (pad texture).
import { chromium, tools } from './browser.mjs';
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
  const r = __core.applyNotation(__model.doc.score, `#allegro 0.2\nm1\n${part}: E5q G5q E5q C5q\nm2\n${part}: D5q F5q E5h\nm3\n${part}: G5q A5q G5q E5q\nm4\n${part}: D5q B4q C5h`, { nextId: __model.nextId, range: { fromMeasure: 0, toMeasure: 3, staves: [{ part, staff: 0 }] } });
  if (r.errors.length) throw new Error(r.errors.join(';'));
  __model.doc.execute({ type: 'batch', commands: r.commands });
  __model.selectMeasures?.(0, 3);
});
// select the four bars through the model so the dialog acts on them
await p.evaluate(() => { const part = __model.doc.score.parts[0].id; __model.selection = { staves: [{ part, staff: 0 }], fromMeasure: 0, toMeasure: 3 }; });
await tools(p, 'edit');
await tools(p, 'edit'); await p.getByTestId('pal-chords').click();
await p.getByTestId('chords-text').fill('C | G7 C | C Am | G C');
await p.getByTestId('dialog-ok').click();
check('the chords are stored per bar', await p.evaluate(() => JSON.stringify(__model.doc.score.measures.map((m) => (m.harmony ?? []).map((h) => h.symbol))) === '[["C"],["G7","C"],["C","Am"],["G","C"]]'));
await p.waitForFunction(() => document.querySelector('.sheet svg .harm'));
check('they are drawn above the staff', await p.evaluate(() => /G7/.test(document.querySelector('.sheet svg').textContent)));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/chords-1-score.png' });

// a bad entry is explained and nothing changes
await tools(p, 'edit'); await p.getByTestId('pal-chords').click();
check('the dialog is prefilled from the score', (await p.getByTestId('chords-text').inputValue()) === 'C | G7 C | C Am | G C');
await p.getByTestId('chords-text').fill('C | Zz');
await p.getByTestId('dialog-ok').click();
check('an unreadable chord is refused with a reason', /not a chord symbol/.test(await p.evaluate(() => __model.notice ?? '')));
await p.getByRole('button', { name: 'Cancel' }).click();

// Pad texture following the chords
await p.getByTestId('file-menu').click().then(() => p.getByTestId('file-arrange').click());
await p.getByTestId('arrange-mode-choir').click();
await p.getByTestId('arrange-from').fill('1');
await p.getByTestId('arrange-to').fill('4');
await p.getByTestId('choir-texture').selectOption('pad');
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('[data-testid="arrange-notes"]');
const notes = await p.getByTestId('arrange-notes').textContent();
check('the report says the chord symbols were followed', /chord symbols were followed on/.test(notes));
check('the report names the pad texture', /Pad texture/.test(notes));
check('the choir score keeps the chord symbols and has held alto notes on "oo"', await p.evaluate(() => {
  const s = __model.doc.score;
  const alto = s.parts[1];
  const ev = s.measures.flatMap((m) => m.voices[`${alto.id}:0:1`] ?? []);
  return s.measures[1].harmony?.map((h) => h.symbol).join() === 'G7,C' && ev.some((e) => e.tieToNext) && ev.filter((e) => e.lyrics[1]).every((e) => e.lyrics[1].text === 'oo');
}));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/chords-2-pad.png' });
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('.sheet svg');

// Transposing the whole score moves the chords with it
await p.evaluate(() => __model.transpose('perfect 5th', 1, 'score', true));
check('transposing moves the chord symbols', await p.evaluate(() => __model.doc.score.measures[1].harmony.map((h) => h.symbol).join() === 'D7,G'));
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
