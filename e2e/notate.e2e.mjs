// Writing music by mouse the way a composer does, then checking that the signs on the page and the sound match the notes.
import { chromium } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });

const events = () => p.evaluate(() => __model.doc.score.measures.flatMap((m, bar) => (Object.values(m.voices)[0] ?? []).map((e) => ({ id: e.id, bar, base: e.duration.base, dots: e.duration.dots, tie: e.tieToNext, slur: Boolean(e.slurStart), pitches: e.pitches.map((x) => `${x.step}${x.alter}/${x.octave}`) }))));
const notes = async () => (await events()).filter((e) => e.pitches.length > 0);
/** Waits until the page shows the score as it now is. */
const settled = () => p.waitForTimeout(1200);
const drawn = () => p.evaluate(() => ({ heads: document.querySelectorAll('.sheet g.note .notehead').length, signs: document.querySelectorAll('.sheet g.accid use').length, ties: document.querySelectorAll('.sheet g.tie path').length, slurs: document.querySelectorAll('.sheet g.slur path').length, dots: document.querySelectorAll('.sheet g.note g.dots ellipse, .sheet g.note g.dots use').length }));
const heard = () => p.evaluate(() => __audio.buildPlayback(__model.doc.score).notes.length);
const staffBox = (bar) => p.locator('.sheet svg g.measure').nth(bar).locator('g.staff').first().boundingBox();
/** The height of a line or space: 0 is the bottom line, 1 the space above it. */
const heightOf = async (halfSpaces) => { const s = await staffBox(0); return s.y + s.height - (halfSpaces * s.height) / 8; };
const head = async (id) => { const box = await p.locator(`.sheet [id="${id}"] .notehead`).boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
const clickNote = async (id) => { const at = await head(id); await p.mouse.click(at.x, at.y); await settled(); };
/** Clicks where the next note of the bar goes: the rest that fills the remainder. */
const enter = async (halfSpaces, length, key) => {
  await p.getByTestId(`pal-${length}`).click();
  const all = await events();
  const rest = all.find((e) => e.pitches.length === 0);
  // an empty bar holds nothing yet: it is the one after the last with anything in it
  const bar = rest?.bar ?? (all.length === 0 ? 0 : all.at(-1).bar + 1);
  const box = rest ? await p.locator(`.sheet [id="${rest.id}"]`).boundingBox() : undefined;
  const s = await staffBox(bar);
  const x = box && box.width < s.width * 0.5 ? box.x + box.width / 2 : s.x + s.width * 0.5;
  if (key) await p.keyboard.down(key);
  await p.mouse.click(x, await heightOf(halfSpaces));
  if (key) await p.keyboard.up(key);
  await settled();
};

for (const [fifths, label] of [[0, 'C major'], [2, 'D major'], [-3, 'E flat major']]) {
  await p.evaluate((fifths) => __model.newScore('melody', { title: 'Notation', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths, mode: 'major' } }), fifths);
  await p.getByTestId('pal-tab-notes').click();
  await p.getByTestId('pal-note').click();
  await settled();
  // bar 1: crotchet, the same space sharpened, then a minim on it again without the key held
  await enter(3, 'quarter');
  await enter(3, 'quarter', 'Shift');
  await enter(3, 'half', 'Shift');
  // bar 2: the same space, plain, as someone does who expects the tie to carry the sharp over
  await enter(3, 'quarter');
  await enter(5, 'eighth');
  await enter(5, 'eighth');
  let list = await notes();
  check(`${label}: six notes entered by mouse, with their sharps`, list.length === 6 && list[0].pitches[0] !== list[1].pitches[0] && list[1].pitches[0] === list[2].pitches[0] && list[3].pitches[0] === list[0].pitches[0], list.map((e) => e.pitches[0]).join(' '));
  // signs: one where the sharpened note first departs; none repeated in that bar; none for the key's own note in the new bar
  let page = await drawn();
  check(`${label}: every note is on the page, with one sharp sign (or natural) for the altered pair`, page.heads === 6 && page.signs === 1, JSON.stringify(page));

  await p.getByTestId('pal-tab-marks').click();
  await p.getByTestId('pal-tie').click();
  await clickNote(list[2].id);
  list = await notes();
  page = await drawn();
  check(`${label}: a tie across the barline takes the sharp with it, is drawn, and sounds as one note`, list[2].tie && list[3].pitches[0] === list[2].pitches[0] && page.ties === 1 && (await heard()) === 5, `${JSON.stringify(page)} ${list[3].pitches[0]}`);

  await p.getByTestId('pal-slur').click();
  await clickNote(list[4].id);
  await clickNote(list[5].id);
  check(`${label}: a slur from two clicks is drawn`, (await drawn()).slurs === 1);

  await p.keyboard.press('Escape');
  await p.getByTestId('pal-tab-notes').click();
  await p.getByTestId('pal-dot').click();
  await clickNote(list[4].id);
  list = await notes();
  page = await drawn();
  check(`${label}: a dotted quaver takes its time from the next, and the dot is drawn`, list[4].dots === 1 && list[5].base === '16th' && page.dots === 1 && page.slurs === 1 && page.ties === 1, `${JSON.stringify(page)} ${list[4].base}${list[4].dots} ${list[5].base}`);
}
check('no browser errors', errs.length === 0, errs.join('; '));
await b.close();
