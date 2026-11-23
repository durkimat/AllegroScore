import { chromium } from 'playwright';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const b = await chromium.launch();
const errs = [];
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const open = async (opts) => { const ctx = await b.newContext(opts); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('pageerror: ' + e)); p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text())); await p.goto(url); return p; };

// ---------- Desktop ----------
let p = await open({ viewport: { width: 1440, height: 900 } });
await p.waitForSelector('.sheet svg', { timeout: 30000 });
check('score renders in a worker (svg present)', true);
check('selection overlay drawn', (await p.locator('.sel-rect').count()) === 1);
check('selection chip shows Soprano 1 bars 5-6', (await p.getByTestId('selection-chip').textContent()).includes('Soprano 1') && (await p.getByTestId('selection-chip').textContent()).includes('bars 5–6'));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-1-initial.png' });

await p.getByRole('button', { name: 'Rework this' }).click();
await p.waitForSelector('[data-testid="card-A"]', { timeout: 15000 });
check('three proposal cards appear', (await p.locator('[data-testid^="card-"]').count()) === 3);
await p.waitForFunction(() => document.querySelectorAll('.prop-0').length > 0, null, { timeout: 15000 });
check('option A previewed in colour (prop-0 notes)', (await p.locator('.prop-0').count()) > 0);
check('real score untouched while previewing', await p.evaluate(() => __model.doc.score.measures[4].voices['S1:0:1'].length === 2));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-2-proposals.png' });

await p.locator('[data-testid="card-B"]').getByRole('button', { name: 'Show on score' }).click();
await p.waitForFunction(() => document.querySelectorAll('.prop-1').length > 0, null, { timeout: 15000 });
check('switching to option B shows prop-1 and hides prop-0', (await p.locator('.prop-1').count()) > 0 && (await p.locator('.prop-0').count()) === 0);

await p.locator('[data-testid="card-B"]').getByRole('button', { name: 'Accept' }).click();
await p.waitForFunction(() => __model.doc.score.measures[5].voices['S1:0:1'].length === 3, null, { timeout: 5000 });
check('accepting B changes the score (bar 6 now 3 notes)', true);
check('proposals cleared after accept', (await p.locator('[data-testid^="card-"]').count()) === 0);
check('undo button enabled with label', (await p.getByTestId('undo').isEnabled()));
await p.waitForTimeout(800);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-3-accepted.png' });
await p.getByTestId('undo').click();
await p.waitForFunction(() => __model.doc.score.measures[5].voices['S1:0:1'].length === 2, null, { timeout: 5000 });
check('undo restores the original score in one step', await p.evaluate(() => !__model.doc.canUndo));

// Click-to-select another staff/bar: click a Tenor 1 note in bar 3.
const el = p.locator('[id="m3-T1-1"]');
const box = await el.boundingBox();
await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await p.waitForFunction(() => document.querySelector('[data-testid="selection-chip"]').textContent.includes('Tenor 1'), null, { timeout: 5000 });
check('clicking the score selects that staff and bar', (await p.getByTestId('selection-chip').textContent()).includes('bar 3'));
await p.getByRole('button', { name: 'Rework this' }).click();
await p.waitForSelector('[data-testid="prof-message"]');
check('Prof declines politely for an unsupported selection', (await p.getByTestId('prof-message').textContent()).includes('demo answer') && (await p.locator('[data-testid^="card-"]').count()) === 0);

// ---------- Phone ----------
p = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.waitForSelector('.sheet svg', { timeout: 30000 });
check('phone: Ask Prof button visible, sheet closed', await p.locator('.fab').isVisible());
await p.locator('.fab').tap();
await p.getByRole('button', { name: 'Rework this' }).tap();
await p.waitForSelector('[data-testid="card-A"]', { timeout: 15000 });
await p.locator('[data-testid="card-C"]').getByRole('button', { name: 'Show on score' }).tap();
await p.waitForFunction(() => document.querySelectorAll('.prop-2').length > 0, null, { timeout: 15000 });
await p.waitForTimeout(500);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-4-phone.png' });
await p.getByRole('button', { name: 'Close' }).tap();
await p.getByRole('button', { name: 'Focus' }).tap();
await p.waitForTimeout(2500);
const svgW = await p.evaluate(() => document.querySelector('.sheet svg').getBoundingClientRect().width);
const staves = await p.evaluate(() => document.querySelector('.sheet g.measure').querySelectorAll(':scope > g.staff').length);
check('phone focus view renders fewer staves than the 10 of the full score', staves > 0 && staves < 10, `staves=${staves} width=${Math.round(svgW)}`);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-5-phone-focus.png' });


// ---------- Note entry (desktop) ----------
p = await open({ viewport: { width: 1440, height: 900 } });
await p.waitForSelector('.sheet svg', { timeout: 30000 });
// screen position of (bar index, staff index, half-spaces above the bottom staff line) at the x of a given event
const at = (bar, staff, hs, eventId) => p.evaluate(({ bar, staff, hs, eventId }) => {
  const svg = document.querySelector('.sheet svg'); const margin = svg.querySelector('g.page-margin');
  const st = svg.querySelectorAll('g.measure')[bar].querySelectorAll(':scope > g.staff')[staff];
  const ys = [...st.querySelectorAll(':scope > path')].slice(0, 5).map((q) => +/^M\s*[-\d.]+[ ,]+([-\d.]+)/.exec(q.getAttribute('d'))[1]);
  const bottom = Math.max(...ys), top = Math.min(...ys), sp = (bottom - top) / 4;
  const ev = document.getElementById(eventId); const head = ev.querySelector('.notehead') ?? ev; const b = head.getBBox();
  const pt = svg.createSVGPoint(); pt.x = b.x + b.width / 2; pt.y = bottom - (hs * sp) / 2;
  const sc = pt.matrixTransform(margin.getScreenCTM()); return { x: sc.x, y: sc.y };
}, { bar, staff, hs, eventId });
const bar3 = () => p.evaluate(() => __model.doc.score.measures[2].voices['S1:0:1'].map((e) => (e.pitches.length ? e.pitches.map((q) => q.step + (q.alter > 0 ? '#' : q.alter < 0 ? 'b' : '') + q.octave).join('+') : 'R') + ':' + e.duration.base));
const original = await bar3();

// Select a note with the select tool, delete it: it becomes a rest and the bar stays full.
let pos = await at(2, 0, 4, 'm3-S1-1');
await p.mouse.click(pos.x, pos.y);
await p.waitForFunction(() => document.querySelectorAll('.ev-selected').length > 0);
check('select tool: clicking a note selects it (highlighted)', true);
await p.getByTestId('pal-delete').click();
check('delete turns the note into a rest of the same length', JSON.stringify(await bar3()) === JSON.stringify(['R:half', original[1]]), JSON.stringify(await bar3()));

// Note tool: hover shows a ghost with the pitch name; click places a quarter note on the A space.
await p.getByTestId('pal-note').click();
await p.getByTestId('pal-quarter').click();
pos = await at(2, 0, 3, 'm3-S1-1');
await p.mouse.move(pos.x, pos.y);
await p.waitForSelector('#ghost-layer .ghost-label');
check('hover ghost shows the pitch it will place (A4)', (await p.locator('.ghost-label').textContent()) === 'A4');
await p.mouse.click(pos.x, pos.y);
await p.waitForFunction(() => __model.doc.score.measures[2].voices['S1:0:1'].length === 3);
check('click places a quarter note and refills the rest of the bar', JSON.stringify(await bar3()) === JSON.stringify(['A4:quarter', 'R:quarter', original[1]]), JSON.stringify(await bar3()));
await p.waitForSelector('.ev-selected');
check('the placed note is selected (highlighted)', (await p.locator('.ev-selected').count()) > 0);

// Up arrow moves the selected note one step. Duration and accidental buttons edit the selection only in the Select tool.
await p.getByTestId('pal-up').click();
await p.getByTestId('pal-select').click();
check('up button moves A4 to B4', (await bar3())[0] === 'B4:quarter');
// Sharp applies to the selected note.
await p.getByTestId('pal-sharp').click();
check('sharp button alters the selected note', (await bar3())[0] === 'B#4:quarter', (await bar3())[0]);
// Longer duration overwrites the following rest.
await p.getByTestId('pal-half').click();
check('half button lengthens the note over the rest', (await bar3()).join(',') === ['B#4:half', original[1]].join(','), (await bar3()).join(','));

// Refuses to cut through an existing note, and says why.
await p.getByTestId('pal-note').click();
await p.getByTestId('pal-quarter').click();
pos = await at(2, 0, 4, 'm3-S1-2');
await p.mouse.click(pos.x, pos.y);
await p.waitForSelector('[data-testid="notice"]');
check('placing over an existing note is refused with a reason', (await p.getByTestId('notice').textContent()).includes('cut through an existing note'));

// Undo everything: back to the original bar in as many steps as edits.
let steps = 0;
while (await p.evaluate(() => __model.doc.canUndo) && steps < 12) { await p.getByTestId('undo').click(); steps++; }
check('undo restores the original bar', JSON.stringify(await bar3()) === JSON.stringify(original), `${steps} undo steps`);

// ---------- Note entry (phone) ----------
p = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.waitForSelector('.sheet svg', { timeout: 30000 });
check('phone: palette visible at the bottom', await p.getByTestId('pal-note').isVisible());
await p.getByTestId('pal-rest').tap();
const rect = await p.evaluate(() => { const r = document.querySelector('.sel-rect').getBoundingClientRect(); return { x: r.x + r.width * 0.8, y: r.y + r.height * 0.3 }; });
await p.touchscreen.tap(rect.x, rect.y);
await p.waitForTimeout(600);
check('phone: tapping with the rest tool edits the score or explains why not', await p.evaluate(() => __model.doc.canUndo || !!__model.notice));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-6-phone-entry.png' });

console.log('browser errors:', errs.length ? errs : 'none');
await b.close();
