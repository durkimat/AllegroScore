// Dialogs work from the keyboard, Score setup shows every part in full, nothing spills out of the palette, and idea cards read well.
import { chromium, tools } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const b = await chromium.launch();
const errs = [];
const open = async (options) => {
  const p = await (await b.newContext(options)).newPage();
  p.on('pageerror', (e) => errs.push('pageerror: ' + e));
  p.on('console', (m) => m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(m.text()) && errs.push('console: ' + m.text()));
  await p.goto(url);
  await p.waitForSelector('.sheet svg', { timeout: 30000 });
  return p;
};
const p = await open({ viewport: { width: 1280, height: 800 } });
const inside = () => p.evaluate(() => Boolean(document.activeElement?.closest('[aria-modal="true"]')));
const tabsStay = async (key) => {
  for (let i = 0; i < 45; i++) { await p.keyboard.press(key); if (!(await inside())) return false; }
  return true;
};

for (const [what, show] of [['Settings', () => __model.openSettings('assistant')], ['Score setup', () => __model.openDialog('setup')]]) {
  await p.locator('[data-testid="undo"]').evaluate((el) => { el.disabled = false; el.focus(); });
  await p.evaluate(show);
  await p.waitForSelector('[aria-modal="true"]');
  check(`${what}: the keyboard moves into it`, await inside());
  check(`${what}: Tab stays inside`, await tabsStay('Tab'));
  check(`${what}: Shift+Tab stays inside`, await tabsStay('Shift+Tab'));
  await p.keyboard.press('Escape');
  check(`${what}: Escape closes it`, (await p.locator('[aria-modal="true"]').count()) === 0);
  check(`${what}: focus goes back where it was`, (await p.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'undo');
}

await p.evaluate(() => { __model.newScore('melody', { title: 'Nine', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }); for (const k of ['soprano', 'soprano', 'alto', 'alto', 'tenor', 'tenor', 'bass', 'bass']) __model.addInstrument(k); });
const tool = await p.evaluate(() => __model.tool);
await p.evaluate(() => __model.openDialog('setup'));
await p.waitForSelector('.setup-parts');
const rows = await p.locator('.setup-parts .row').evaluateAll((els) => els.map((row) => {
  const name = row.querySelector('input');
  const tops = [...row.children].map((c) => c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2);
  return { oneLine: Math.max(...tops) - Math.min(...tops) < 4, readable: name.scrollWidth <= name.clientWidth + 1 && name.clientWidth >= 120 };
}));
check('Score setup: every part is on one line with its name in full', rows.length === 9 && rows.every((r) => r.oneLine && r.readable), JSON.stringify(rows));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/dialogs-setup.png' });
await p.locator('.setup-parts button').first().focus();
await p.keyboard.press('n');
check('keys do not reach the score while a dialog is open', (await p.evaluate(() => __model.tool)) === tool);
await p.keyboard.press('Escape');

await tools(p, 'marks');
const spill = await p.locator('.palette button').evaluateAll((els) => els.filter((el) => el.getClientRects().length && el.scrollWidth > el.clientWidth + 1).map((el) => el.dataset.testid));
check('no palette mark spills out of its button', spill.length === 0, spill.join(' '));
const spans = await p.locator('.palette button > .glyph').evaluateAll((els) => els.filter((el) => el.getClientRects().length && el.scrollWidth > el.clientWidth + 1).map((el) => `${el.parentElement.dataset.testid}:${el.scrollWidth}>${el.clientWidth}`));
check('no palette mark is cut off', spans.length === 0, spans.join(' '));
check('the fermata is drawn, not a font character', (await p.getByTestId('pal-art-fermata').locator('svg').count()) === 1);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/dialogs-marks.png' });

// an idea card: its buttons come before the long text, and what the rules found is said in words
const card = await open({ viewport: { width: 1280, height: 800 } });
await card.getByRole('button', { name: 'Rework this' }).click();
await card.waitForSelector('[data-testid="card-A"]', { timeout: 30000 });
check('an idea card offers Hear and Accept above its details', await card.locator('[data-testid="card-A"]').evaluate((el) => {
  const top = (s) => el.querySelector(s)?.getBoundingClientRect().top ?? Infinity;
  return top('[data-testid="hear-A"]') < top('.check-summary') && top('[data-testid="hear-A"]') < top('.more');
}));
check('the long explanation and library note are folded away', !(await card.getByTestId('lib-A-melody.passing-tones').isVisible()));
check('a technique is named in words, not by its id', (await card.getByTestId('tech-melody.passing-tones').textContent()) === 'Passing tones');

// less on show: three suggestions with the rest behind More, one home for each setting, and every tool named
const d = await open({ viewport: { width: 1280, height: 800 } });
const shown = () => d.locator('.prof .actions button').allTextContents();
check('three suggestions, then More', (await shown()).length === 4);
await d.getByTestId('more-choices').click();
check('More shows the others', (await shown()).includes('Check for problems'));
await d.getByTestId('file-menu').click();
check('appearance is set in Settings only', (await d.getByTestId('theme-dark').count()) === 0);
await d.keyboard.press('Escape');
for (const tab of ['marks', 'edit']) {
  await tools(d, tab);
  const unnamed = await d.locator('.palette button[data-testid^="pal-"]:not(.more)').evaluateAll((els) => els.filter((el) => !el.querySelector('.t')?.getClientRects().length).map((el) => el.dataset.testid));
  check(`every tool with the ${tab} section open shows its name`, unnamed.length === 0, unnamed.join(' '));
}

// help: the words are explained, and a dialog whose changes apply at once has no Cancel

await d.getByTestId('help-open').click();
await d.getByTestId('glossary-find').fill('leading');
check('Help explains a theory word', /7th note/.test(await d.getByTestId('glossary').textContent()));
check('Help closes with one button', (await d.locator('.modal-actions button').count()) === 1);
await d.keyboard.press('Escape');
await d.evaluate(() => __model.openDialog('setup'));
await d.getByTestId('setup-title').fill('Kept');
await d.keyboard.press('Escape');
check('Score setup keeps what was typed however it is closed', (await d.evaluate(() => __model.doc.score.title)) === 'Kept');

// sizes of window: playback is never hidden behind the tools, and the score keeps its name on a small laptop or tablet
for (const [width, height, touch] of [[800, 1000, true], [1024, 768, true], [1100, 700, false]]) {
  const w = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  const clear = await w.getByTestId('play').evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
  check(`${width} wide: the play button can be pressed`, clear);
  if (width > 900) check(`${width} wide: the score's title shows`, await w.getByTestId('score-title').isVisible());
  check(`${width} wide: the top bar does not spill`, await w.evaluate(() => document.querySelector('header').scrollWidth <= document.querySelector('header').clientWidth + 1));
}

for (const width of [1280, 1440]) {
  const w = await open({ viewport: { width, height: 800 } });
  const tops = await w.locator('[data-testid="transport"] button, [data-testid="transport"] select').evaluateAll((els) => els.filter((el) => el.getClientRects().length).map((el) => { const r = el.getBoundingClientRect(); return r.y + r.height / 2; }));
  check(`${width} wide: playback is one line`, Math.max(...tops) - Math.min(...tops) < 6);
}

// when things go wrong: a file that will not open says so and stays, and a score replaced by accident comes back
const x = await open({ viewport: { width: 1280, height: 800 } });
const before = await x.evaluate(() => __model.doc.score.title);
await x.getByTestId('file-input').setInputFiles({ name: 'notes.xml', mimeType: 'text/xml', buffer: Buffer.from('just some words') });
await x.getByTestId('open-failed').waitFor();
check('a file that cannot be read is explained, and nothing changes', /Nothing has changed/.test(await x.getByTestId('open-failed').textContent()) && (await x.evaluate(() => __model.doc.score.title)) === before);
await x.keyboard.press('Escape');
await x.evaluate(() => __model.newScore('melody', { title: 'Replacement', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }));
await x.getByTestId('file-menu').click();
await x.getByTestId('file-previous').click();
check('the previous score can be brought back', (await x.evaluate(() => __model.doc.score.title)) === before);

// menus, pop-ups and tabs from the keyboard
const k = await open({ viewport: { width: 1280, height: 800 } });
const focused = () => k.evaluate(() => document.activeElement?.getAttribute('data-testid'));
await k.keyboard.press('Shift'); await k.getByTestId('file-menu').focus(); await k.keyboard.press('Enter');
check('File menu: focus is on its first item', (await focused()) === 'file-new', await focused());
await k.keyboard.press('ArrowDown');
check('File menu: arrows move between items', (await focused()) === 'file-open', await focused());
await k.keyboard.press('Escape');
check('File menu: Escape gives focus back to File', (await focused()) === 'file-menu', await focused());
await k.keyboard.press('Enter'); await k.keyboard.press('End'); await k.keyboard.press('ArrowUp'); await k.keyboard.press('Enter');
await k.locator('[aria-modal="true"]').waitFor(); await k.keyboard.press('Escape');
check('a dialog opened from the menu gives focus back to File', (await focused()) === 'file-menu', await focused());
const note = await k.evaluate(() => Object.values(__model.doc.score.measures[0].voices)[0][0].id);
await k.locator(`[id="${note}"]`).click({ button: 'right', force: true });
check('right-click menu: focus is inside it', await k.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="context-menu"]'))));
await k.keyboard.press('ArrowDown'); await k.keyboard.press('Escape');
check('right-click menu: Escape closes it and leaves the note selected', (await k.getByTestId('context-menu').count()) === 0 && (await k.evaluate(() => __model.selectedEventId)) === note);
await k.getByTestId('audition-settings').click();
check('edit playback settings explain each choice', await k.getByText('Just the note you picked or changed').isVisible());
await k.keyboard.press('Escape');
await k.keyboard.press('Shift'); await k.getByTestId('prof-tab-prof').focus(); await k.keyboard.press('ArrowRight');
check('arrows move along the panel tabs', (await focused()) === 'prof-tab-problems' && (await k.getByTestId('problems').count()) === 1);
await k.getByTestId('pal-tab-edit').focus(); await k.keyboard.press('Enter');
check('a section of the toolbar opens from the keyboard', (await k.getByTestId('pal-tab-edit').getAttribute('aria-expanded')) === 'true' && (await focused()) === 'pal-tab-edit');
await k.evaluate((id) => __model.selectEvent(id), note);
await k.getByTestId('file-menu').focus();
await k.keyboard.press('Tab');
check('Tab leaves a button reached from the keyboard', (await focused()) !== 'file-menu' && (await k.evaluate(() => __model.selectedEventId)) === note, await focused());
await k.getByTestId('pal-tab-edit').click(); await k.keyboard.press('ArrowRight');
check('after opening a section, the arrows still move about the score', (await k.evaluate(() => __model.selectedEventId)) !== note && (await focused()) === 'pal-tab-edit', await focused());

// a long score stays quick because selecting does not draw it again
await k.evaluate(() => { window.__drawn = document.querySelector('.sheet svg'); __model.selectEvent(null); });
await k.evaluate((id) => __model.selectEvent(id), note);
check('selecting a note marks it without drawing the score again', await k.evaluate((id) => window.__drawn.isConnected && document.getElementById(id).classList.contains('ev-selected'), note));
await k.evaluate(() => __model.selectEvent(null));
check('and takes the mark off again', (await k.locator('.sheet .ev-selected').count()) === 0);

// the highlighted bar goes with the note that was written
const followed = () => k.evaluate(() => { const at = __core.locateEvent(__model.doc.score, __model.selectedEventId); const s = __model.selection; return s.staves.length === 1 && s.staves[0].part === __core.parseVoiceKey(at.voice).part && s.fromMeasure === at.measureIndex && s.toMeasure === at.measureIndex; });
await k.evaluate(() => { __model.select({ staves: [{ part: __model.doc.score.parts[0].id, staff: 0 }], fromMeasure: 0, toMeasure: 0 }); __model.setTool('select'); __model.placeAt({ part: __model.doc.score.parts[1].id, staff: 0, measure: 2, startTicks: 0, halfSpaces: 4 }); });
check('after placing a note, its bar and part are highlighted', await followed());
await k.evaluate(() => __model.select({ staves: [{ part: __model.doc.score.parts[0].id, staff: 0 }], fromMeasure: 0, toMeasure: 0 }));
await k.keyboard.press('c');
check('and the same for a typed note', await followed());

const first = await open({ viewport: { width: 1280, height: 800 }, firstRun: true });
await first.waitForSelector('[data-testid="welcome"]');
check('Welcome: the keyboard starts inside it', await first.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="welcome"]'))));
await first.keyboard.press('Escape');
check('Welcome: Escape skips it', (await first.getByTestId('welcome').count()) === 0);
const singer = await open({ viewport: { width: 1280, height: 800 } });
await singer.evaluate(() => __model.openSettings('sound'));
await singer.getByTestId('setup-sing-words').uncheck();
await singer.reload();
await singer.waitForSelector('.sheet svg', { timeout: 30000 });
check('turning the words\' vowels off is remembered', await singer.evaluate(() => __model.singWords === false));
// Check my setup, with things broken on purpose
const sick = await open({ viewport: { width: 1280, height: 800 } });
await sick.getByTestId('help-open').click();
await sick.getByTestId('check-setup').click();
await sick.getByTestId('checkup').waitFor();
check('Check my setup: saving and internet are fine', (await sick.getByTestId('check-saving').getAttribute('data-status')) === 'ok' && (await sick.getByTestId('check-internet').getAttribute('data-status')) === 'ok');
check('Check my setup: no account line, and no report, on a server without accounts', (await sick.getByTestId('check-account').count()) === 0 && (await sick.getByTestId('report').count()) === 0);
await sick.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/dialogs-checkup.png' });
await sick.context().setOffline(true);
await sick.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
await sick.getByTestId('check-again').click();
await sick.getByTestId('fix-saving').waitFor();
check('Check my setup: offline is noticed', (await sick.getByTestId('check-internet').getAttribute('data-status')) === 'warn');
const saved = sick.waitForEvent('download', { timeout: 10000 });
await sick.getByTestId('fix-saving').click();
check('Check my setup: work that is not being kept can be saved to a file', Boolean(await saved));
await sick.context().setOffline(false);
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await b.close();
