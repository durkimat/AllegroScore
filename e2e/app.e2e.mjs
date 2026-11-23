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

console.log('browser errors:', errs.length ? errs : 'none');
await b.close();
