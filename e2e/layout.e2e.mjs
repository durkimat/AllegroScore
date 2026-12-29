// The layout: one-row top bar, floating playback, paper page, the Prof toggle and Properties tab, and the two tablet shapes.
import { chromium } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const shots = process.env.SHOT_DIR ?? '/tmp';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const open = async (options) => {
  const p = await (await b.newContext(options)).newPage();
  p.on('pageerror', (e) => errs.push('pageerror: ' + e));
  p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
  await p.goto(url);
  await p.waitForSelector('.sheet svg', { timeout: 30000 });
  await p.waitForTimeout(800);
  return p;
};
const box = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; }, sel);

// ---- desktop ----
let p = await open({ viewport: { width: 1440, height: 900 } });
check('the top bar is one row, with nothing spilling out', (await box(p, 'header')).h === 48 && await p.evaluate(() => document.querySelector('header').scrollWidth <= document.querySelector('header').clientWidth));
const head = await box(p, '.paper-head');
check('the score opens at its top, with the title showing on the page', head.y >= 48 && (await p.getByTestId('paper-head').textContent()).includes('Gloria'));
const t = await box(p, '.transport');
const score = await box(p, '.score');
check('playback sits under the score, not over it', t.y >= score.bottom - 1 && t.x >= score.x && t.right <= score.right + 1);
await p.getByTestId('audition-settings').click();
const pop = await box(p, '[data-testid="audition-panel"]');
check('the edit playback settings open above the bar, on screen', pop.y >= 0 && pop.x >= 0 && pop.right <= 1440 && pop.bottom <= t.bottom);
await p.getByTestId('audition-settings').click();
await p.evaluate(() => __model.doc.execute({ type: 'setComposer', composer: 'M. Example' }));
await p.waitForTimeout(300);
check('the composer is shown under the title', (await p.getByTestId('paper-head').textContent()).includes('M. Example'));
const before = (await box(p, '.score')).w;
await p.getByTestId('prof-toggle').click();
check('the Prof button hides the panel and the score takes the room', !(await p.locator('.prof-wrap').isVisible()) && (await box(p, '.score')).w > before + 300);
await p.getByTestId('prof-toggle').click();
check('and shows it again', await p.locator('.prof-wrap').isVisible());
await p.getByTestId('prof-tab-properties').click();
check('with no note selected, Properties is about the bar', (await p.getByTestId('properties').textContent()).includes('Bar'));
const id = await p.evaluate(() => __model.doc.score.measures[0].voices['S1:0:1'][0].id);
await p.evaluate((i) => __model.selectEvent(i), id);
await p.getByTestId('prop-accent').check();
await p.getByTestId('prop-dynamic').selectOption('f');
const ev = () => p.evaluate((i) => { const e = __core.locateEvent(__model.doc.score, i).event; return { a: e.articulations?.join() ?? '', d: e.dynamic ?? '' }; }, id);
check('with a note selected it shows the note, and its settings change it', (await p.getByTestId('properties').textContent()).includes('Soprano 1') && (await ev()).a === 'accent' && (await ev()).d === 'f', JSON.stringify(await ev()));
await p.getByTestId('file-menu').click();
check('the File menu opens with named items', await p.getByTestId('file-new').isVisible());
await p.mouse.click(700, 500);
check('and closes on a click elsewhere', (await p.getByTestId('file-new').count()) === 0);
await p.getByTestId('command-open').click();
check('the search box opens the command search', (await p.getByTestId('command-input').count()) === 1);
await p.keyboard.press('Escape');
await p.screenshot({ path: `${shots}/layout-1-desktop.png` });
const lum = (sel) => p.evaluate((q) => { const m = getComputedStyle(document.querySelector(q)).backgroundColor.match(/\d+/g).map(Number); return (m[0] + m[1] + m[2]) / 3; }, sel);
await p.getByTestId('settings-open').click();
await p.getByTestId('settings-tab-appearance').click();
await p.getByTestId('settings-theme-dark').click();
await p.getByTestId('settings-close').click();
check('dark mode darkens the controls and keeps the paper light', (await lum('header')) < 60 && (await lum('.prof')) < 60 && (await lum('.paper')) > 230);
await p.screenshot({ path: `${shots}/layout-4-dark.png` });
await p.reload();
await p.waitForSelector('.sheet svg', { timeout: 30000 });
check('the choice is remembered', (await lum('header')) < 60);
await p.evaluate(() => __model.setTheme('light'));
await p.waitForTimeout(200);
check('and light comes back', (await lum('header')) > 230);

// ---- page view: the printed pages on screen ----
await p.getByTestId('page-view-open').click();
await p.waitForSelector('[data-testid="page-sheet"] svg', { timeout: 60000 });
const pages = await p.locator('[data-testid="page-sheet"]').count();
const shape = await box(p, '[data-testid="page-sheet"]');
check('page view shows the score as A4 pages', pages >= 1 && Math.abs(shape.w / shape.h - 210 / 297) < 0.02, `${pages} page(s), ${Math.round(shape.w)}x${Math.round(shape.h)}`);
check('with the title and the music on the first', await p.locator('[data-testid="page-sheet"]').first().evaluate((e) => e.textContent.includes('Gloria') && e.querySelectorAll('svg g.measure').length > 0));
await p.screenshot({ path: `${shots}/layout-5-pages.png` });
await p.getByTestId('page-landscape').check();
await p.waitForFunction(() => document.querySelector('[data-testid="page-sheet"] svg') && (() => { const r = document.querySelector('[data-testid="page-sheet"]').getBoundingClientRect(); return r.width > r.height; })(), null, { timeout: 60000 });
check('turning the paper lays it out again, landscape', true);
await p.keyboard.press('Escape');
check('Escape goes back to editing', (await p.getByTestId('page-view').count()) === 0 && (await p.locator('.sheet svg').count()) > 0);

// ---- tablet, held sideways ----
p = await open({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
const bar = await box(p, '.palette');
check('tablet: the tools are a bar along the bottom', bar.w > 1100 && bar.y > 650, JSON.stringify(bar));
check('tablet: the score has the full width until Prof is asked for', !(await p.locator('.prof-wrap').isVisible()) && (await box(p, '.score')).w > 1150);
check('tablet: playback sits above the tools', (await box(p, '.transport')).bottom <= bar.y + 1);
await p.getByTestId('prof-toggle').tap();
check('tablet: the Prof button brings the panel in', await p.locator('.prof-wrap').isVisible());
await p.getByTestId('prof-toggle').tap();
// holding a finger on a note opens the menu; a drag (a scroll) does not
const note = await p.evaluate(() => { const id = __model.doc.score.measures[0].voices['S1:0:1'][0].id; const r = document.querySelector(`[id="${id}"] .notehead`).getBoundingClientRect(); return { id, x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
const cdp = await p.context().newCDPSession(p);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
await touch('touchStart', note.x, note.y);
await p.waitForTimeout(800);
await touch('touchEnd');
check('tablet: a long press on a note opens its menu', (await p.getByTestId('context-menu').count()) === 1 && (await p.evaluate(() => __model.selectedEventId)) === note.id);
await p.getByTestId('menu-staccato').tap();
check('tablet: and the menu works by tapping', await p.evaluate((id) => __core.locateEvent(__model.doc.score, id).event.articulations?.includes('staccato'), note.id));
await touch('touchStart', note.x, note.y);
await touch('touchMove', note.x, note.y - 60);
await p.waitForTimeout(800);
await touch('touchEnd');
check('tablet: a finger that moves is scrolling, and opens nothing', (await p.getByTestId('context-menu').count()) === 0);
await p.screenshot({ path: `${shots}/layout-2-tablet.png` });

// ---- tablet, held upright ----
p = await open({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
const paper = await box(p, '.paper');
check('upright tablet: the whole width of the page fits on the screen', paper.x >= 0 && paper.right <= 821, JSON.stringify(paper));
await p.locator('.fab').tap();
await p.waitForTimeout(500);
check('upright tablet: Prof comes up as a sheet from the bottom', (await box(p, '.prof-wrap')).w > 800 && (await box(p, '.prof-wrap')).y > 400);
await p.screenshot({ path: `${shots}/layout-3-upright.png` });

// ---- following playback when a line of music is taller than the window ----
p = await open({ viewport: { width: 1280, height: 520 } });
const where = () => p.evaluate(() => {
  const sc = document.querySelector('.score');
  const top = sc.getBoundingClientRect().top;
  return { scroll: sc.scrollTop, view: sc.clientHeight, lines: [...document.querySelector('.sheet').children].map((l) => { const r = l.getBoundingClientRect(); return { top: r.top - top + sc.scrollTop, height: r.height }; }), playing: [...document.querySelectorAll('.sheet .ev-playing')].map((n) => [...document.querySelector('.sheet').children].findIndex((l) => l.contains(n))) };
});
let at = await where();
const tall = at.lines.length > 1 && at.lines[0].height > at.view;
check('follow: the sample has lines taller than this window', tall, JSON.stringify([at.view, at.lines.map((l) => Math.round(l.height))]));
if (tall) {
  // reading the lower parts
  const chosen = at.lines[0].top + Math.min(200, at.lines[0].height - at.view);
  await p.evaluate((y) => { document.querySelector('.score').scrollTop = y; }, chosen);
  await p.evaluate(() => __model.play('start'));
  const seen = [];
  let moved;
  for (let i = 0; i < 200 && !moved; i++) {
    await p.waitForTimeout(150);
    at = await where();
    if (at.playing.length > 0 && Math.max(...at.playing) === 0) seen.push(at.scroll);
    if (at.playing.length > 0 && Math.max(...at.playing) === 1) { await p.waitForTimeout(900); moved = await where(); }
  }
  check('follow: the view does not jump up and down within a line', seen.length > 3 && seen.every((s) => Math.abs(s - seen[0]) < 2), JSON.stringify([...new Set(seen.map(Math.round))]));
  const offset = seen[0] - at.lines[0].top;
  const expected = moved && moved.lines[1].top + Math.min(offset, moved.lines[1].height - moved.view + 20);
  check('follow: on the next line the same parts stay in view', !!moved && Math.abs(moved.scroll - expected) < 4, JSON.stringify([moved?.scroll, expected]));
  await p.evaluate(() => __model.player.stop());
}

check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await b.close();
