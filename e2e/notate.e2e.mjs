// Writing music by mouse the way a composer does, then checking that the signs on the page and the sound match the notes.
import { chromium, tools } from './browser.mjs';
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
const heightOf = async (halfSpaces) => {
  // from the staff lines themselves: the box of the whole staff takes in the clef, which sticks out above and below
  const ys = await p.locator('.sheet svg g.measure').first().locator('g.staff').first().evaluate((staff) => [...staff.querySelectorAll(':scope > path')].map((l) => { const r = l.getBoundingClientRect(); return r.y + r.height / 2; }));
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  return bottom - (halfSpaces * (bottom - top)) / 8;
};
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
  if (key) {
    // a semitone up: press on the line or space, hold Shift and slide up one
    await p.mouse.move(x, await heightOf(halfSpaces));
    await p.mouse.down();
    await p.keyboard.down(key);
    await p.mouse.move(x, await heightOf(halfSpaces + 1), { steps: 4 });
    await p.mouse.up();
    await p.keyboard.up(key);
  } else await p.mouse.click(x, await heightOf(halfSpaces));
  await settled();
};

for (const [fifths, label] of [[0, 'C major'], [2, 'D major'], [-3, 'E flat major']]) {
  await p.evaluate((fifths) => __model.newScore('melody', { title: 'Notation', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths, mode: 'major' } }), fifths);
  
  await p.evaluate(() => __model.setTool('select')); 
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

  await tools(p, 'marks');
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
  
  await p.getByTestId('pal-dot').click();
  await clickNote(list[4].id);
  list = await notes();
  page = await drawn();
  check(`${label}: a dotted quaver takes its time from the next, and the dot is drawn`, list[4].dots === 1 && list[5].base === '16th' && page.dots === 1 && page.slurs === 1 && page.ties === 1, `${JSON.stringify(page)} ${list[4].base}${list[4].dots} ${list[5].base}`);
}
// One pointer for everything: writing, moving, removing, copying and dragging from the toolbar, with no mode to switch.
await p.evaluate(() => __model.newScore('melody', { title: 'One pointer', bars: 3, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }));
await p.evaluate(() => __model.setVoice(1));
await settled();
const line = async (bar = 0, voice = 1) => p.evaluate(([bar, voice]) => (Object.entries(__model.doc.score.measures[bar].voices).find(([k]) => k.endsWith(`:${voice}`))?.[1] ?? []).map((e) => `${e.pitches.length ? e.pitches.map((x) => x.step + (x.alter || '') + x.octave).join('+') : 'R'}:${e.duration.base}`).join(' '), [bar, voice]);
const xOf = async (id) => { const box = await p.locator(`.sheet [id="${id}"]`).boundingBox(); return box.x + box.width / 2; };
const idAt = (bar, i) => p.evaluate(([bar, i]) => Object.values(__model.doc.score.measures[bar].voices)[0][i].id, [bar, i]);
const slide = async (from, to, shift) => {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  if (shift) await p.keyboard.down('Shift');
  await p.mouse.move(to.x, to.y, { steps: 8 });
  await p.mouse.up();
  if (shift) await p.keyboard.up('Shift');
  await settled();
};

// press, slide, let go: the note is where the pointer was let go
await p.getByTestId('pal-quarter').click();
let s = await staffBox(0);
await slide({ x: s.x + s.width * 0.5, y: await heightOf(0) }, { x: s.x + s.width * 0.5, y: await heightOf(2) });
check('a press slid up writes the note where it is let go', (await line()).startsWith('G4:quarter'), await line());
const first = await idAt(0, 0);

await clickNote(first);
check('clicking a note picks it and writes nothing', (await p.evaluate(() => __model.selectedEventId)) === first && (await notes()).length === 1);
await p.keyboard.press('Control+c');
await p.keyboard.press('Control+v');
await p.keyboard.press('Control+v');
await settled();
check('Ctrl+C then Ctrl+V lays down copies one after another', (await line()) === 'G4:quarter G4:quarter G4:quarter R:quarter', await line());

// drag the third copy up two steps, then on into the next bar
const third = await idAt(0, 2);
let at = await head(third);
await slide(at, { x: at.x, y: await heightOf(4) });
check('dragging a note up changes its pitch', (await line()) === 'G4:quarter G4:quarter B4:quarter R:quarter', await line());
at = await head(await idAt(0, 2));
s = await staffBox(1);
await slide(at, { x: s.x + s.width * 0.3, y: await heightOf(4) });
check('dragging a note sideways takes it to another bar', (await line()) === 'G4:quarter G4:quarter R:quarter R:quarter' && (await line(1)).startsWith('B4:quarter'), `${await line()} | ${await line(1)}`);

// Shift while dragging: semitones
at = await head(await idAt(1, 0));
await slide(at, { x: at.x, y: await heightOf(5) }, true);
check('Shift and drag moves by semitones', (await line(1)).startsWith('C5:quarter'), await line(1));

// back onto the toolbar to remove it
at = await head(await idAt(1, 0));
const bin = await p.getByTestId('pal-tab-edit').boundingBox();
await slide(at, { x: bin.x + bin.width / 2, y: bin.y + bin.height + 30 });
check('dragging a note onto the toolbar removes it', !(await line(1)).includes('C5'), await line(1));

// a note on a note: same length is a chord, another length a second voice
await p.keyboard.press('Escape');
await p.getByTestId('pal-quarter').click();
await p.mouse.click(await xOf(await idAt(0, 0)), await heightOf(6));
await settled();
check('a note of the same length written above a note makes a chord', (await line()).startsWith('G4+D5:quarter'), await line());
await p.keyboard.press('Escape');
await p.getByTestId('pal-half').click();
await p.mouse.click(await xOf(await idAt(0, 1)), await heightOf(8));
await settled();
check('a note of another length goes into a second voice', (await line(0, 2)).includes('F5:half') && (await line()).includes('G4:quarter'), await line(0, 2));

// from the toolbar: a length onto the staff, a sign onto a note
await p.keyboard.press('Escape');
s = await staffBox(2);
await p.getByTestId('pal-half').dragTo(p.locator('.sheet'), { targetPosition: await p.locator('.sheet').boundingBox().then(async (sheet) => ({ x: s.x + s.width * 0.3 - sheet.x, y: (await heightOf(3)) - sheet.y })) });
await settled();
check('a length dragged from the toolbar is written where it is dropped', (await line(2)).startsWith('A4:half'), await line(2));
const dropped = await idAt(2, 0);
const sheet = await p.locator('.sheet').boundingBox();
const h = await head(dropped);
await p.getByTestId('pal-sharp').dragTo(p.locator('.sheet'), { targetPosition: { x: h.x - sheet.x, y: h.y - sheet.y } });
await settled();
check('a sharp dragged onto a note sharpens it', (await line(2)).startsWith('A14:half') && (await p.evaluate(() => __model.tool)) === 'select', await line(2));

// a longer note where notes are in the way takes their place, says so, and can be undone
await p.keyboard.press('Escape');
await p.getByTestId('pal-whole').click();
s = await staffBox(0);
const before = await line();
await p.keyboard.press('Escape');
await p.mouse.click(await xOf(await idAt(0, 1)), await heightOf(1));
await settled();
await p.evaluate(() => __model.undo());
await settled();
check('undo puts back what was there', (await line()) === before, await line());

// sweeping sideways across the staff selects bars and writes nothing
const count = (await notes()).length;
s = await staffBox(1);
await slide({ x: s.x + s.width * 0.2, y: s.y + s.height / 2 }, { x: (await staffBox(2)).x + (await staffBox(2)).width * 0.6, y: s.y + s.height / 2 });
check('a sideways sweep selects the bars', (await p.evaluate(() => [__model.selection.fromMeasure, __model.selection.toMeasure].join())) === '1,2' && (await notes()).length === count, await p.evaluate((count) => JSON.stringify([__model.selection, __model.tool, count]), count) + (await notes()).length);

check('no browser errors', errs.length === 0, errs.join('; '));
await b.close();
