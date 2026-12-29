// Several scores open at once: a locked source, "arrange for instruments" into a new tab, transposing parts written in their own pitch.
import { chromium } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const b = await chromium.launch();
const errs = [];
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });

check('one score open: no tab bar', (await p.getByTestId('tabs').count()) === 0);
await p.getByTestId('source-input').setInputFiles('packages/core/fixtures/choir-gloria.musicxml');
await p.waitForFunction(() => __model.tabs.length === 2, null, { timeout: 15000 });
await p.waitForSelector('[data-testid="tabs"]');
check('opening a source adds a tab, and it is locked', await p.evaluate(() => __model.role === 'source' && __model.doc.locked));
check('both tabs are listed', (await p.locator('[data-testid^="tab-"][role="tab"]').count()) === 2);

// A locked source refuses edits (the message appears, the score stays as it was).
const before = await p.evaluate(() => JSON.stringify(__model.doc.score));
await p.evaluate(() => __model.setInstrument(__model.doc.score.parts[0].id, 'flute'));
check('editing a locked source is refused with a message', (await p.getByTestId('notice').textContent()).includes('locked source'));
check('the locked source is unchanged', (await p.evaluate(() => JSON.stringify(__model.doc.score))) === before);
await p.evaluate(() => __model.undo());
check('undo on a locked source does nothing', (await p.evaluate(() => JSON.stringify(__model.doc.score))) === before);

// Arrange the first part's first bars for clarinet and horn.
const firstPart = await p.evaluate(() => __model.doc.score.parts[0].id);
await p.getByTestId('file-menu').click().then(() => p.getByTestId('file-arrange').click());
await p.getByTestId('arrange-title').fill('Gloria for winds');
await p.getByTestId('arrange-from').fill('1');
await p.getByTestId('arrange-to').fill('4');
await p.getByTestId('arrange-instrument-0').selectOption('clarinet');
await p.getByTestId('arrange-add-line').click();
await p.getByTestId('arrange-instrument-1').selectOption('horn');
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/arrange-1-dialog.png' });
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('[data-testid="arrange-report"]');
check('a new tab opens with the arranged score', await p.evaluate(() => __model.tabs.length === 3 && __model.activeTab === 2 && __model.role === 'target'));
check('the arrangement has the two instruments, transposing', await p.evaluate(() => { const s = __model.doc.score; return s.parts.length === 2 && s.parts[0].instrument === 'clarinet' && s.parts[0].transpose.semitones === -2 && s.parts[1].instrument === 'horn' && s.parts[1].transpose.semitones === -7; }));
check('it holds the four chosen bars', await p.evaluate(() => __model.doc.score.measures.length === 4));
check('the report lists each instrument', (await p.locator('[data-testid^="arrange-result-"]').count()) === 2);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/arrange-2-report.png' });
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('.sheet svg');

// The exported file is written pitch.
const xml = await p.evaluate(() => __core.writeMusicXml(__model.doc.score));
check('export carries <transpose> for both parts', (xml.match(/<transpose>/g) ?? []).length === 2);
const back = await p.evaluate((x) => { const r = __core.parseMusicXml(x, __core.createSequentialIds(1)).score; return r.parts.map((q) => q.transpose); }, xml);
check('and reads back the same transposition', back[0].steps === -1 && back[1].steps === -4);

// Placing a note by hand in the clarinet staff: the score keeps the sounding pitch (clicked written pitch minus a tone).
const placed = await p.evaluate(() => {
  const part = __model.doc.score.parts[0];
  __model.doc.execute(__core.appendMeasures(1, __model.nextId));
  const mi = __model.doc.score.measures.findIndex((m) => (m.voices[`${part.id}:0:1`] ?? []).length === 0);
  if (mi < 0) return 'no empty bar';
  __model.setTool('select');
  __model.placeAt({ part: part.id, staff: 0, measure: mi, startTicks: 0, halfSpaces: 4 /* the staff's middle line: B4 written in treble clef */ });
  const e = Object.values(__model.doc.score.measures[mi].voices).flat()[0];
  const q = e.pitches[0];
  return `${q.step}${q.alter}${q.octave}`;
});
check('a note placed on the middle line of a clarinet staff sounds a tone lower (A4)', placed === 'A04', placed);

// Switch back to the source, then close the arrangement.
await p.getByTestId('tab-0').getByRole('button').first().click();
check('switching tabs brings the source back', await p.evaluate(() => __model.activeTab === 0 && __model.role === 'target'));
await p.getByTestId('tab-close-2').click();
check('closing a tab leaves the others', await p.evaluate(() => __model.tabs.length === 2));

check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
