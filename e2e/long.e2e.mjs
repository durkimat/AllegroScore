// A long score: after an edit only the changed line is engraved again, it looks as it would in a fresh layout, and clicking still works there.
//   APP_URL=http://localhost:4173/ node e2e/long.e2e.mjs
import { chromium } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(m.text()) && errs.push(m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });

// 80 bars for four voices, quarter notes
const BARS = 80;
const PARTS = [['Soprano', 'G', 2, 5], ['Alto', 'G', 2, 4], ['Tenor', 'G', 2, 4], ['Bass', 'F', 4, 3]];
const xml = `<?xml version="1.0"?><score-partwise version="4.0"><work><work-title>Long</work-title></work><part-list>${PARTS.map((x, i) => `<score-part id="P${i + 1}"><part-name>${x[0]}</part-name></score-part>`).join('')}</part-list>${PARTS.map(([, sign, line, octave], i) => `<part id="P${i + 1}">${Array.from({ length: BARS }, (_, m) =>
  `<measure number="${m + 1}">${m === 0 ? `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>${sign}</sign><line>${line}</line></clef></attributes>` : ''}${['C', 'D', 'E', 'D'].map((s) => `<note><pitch><step>${s}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`).join('')}</measure>`).join('')}</part>`).join('')}</score-partwise>`;
const open = async () => {
  await p.evaluate((xml) => __model.openFile(new File([xml], 'long.musicxml')), xml);
  await p.waitForFunction((n) => document.querySelectorAll('.sheet g.measure').length === n, BARS, { timeout: 30000 });
};
await open();
const lines = () => p.evaluate(() => [...document.querySelectorAll('.sheet > .line')].map((l) => l.querySelectorAll('g.measure').length));
const before = await lines();
check('the score is drawn a line at a time', before.length > 5 && before.reduce((a, n) => a + n, 0) === BARS, before.join());

/** Remembers the lines on screen, makes a change, and says which of them were drawn again once the change shows. */
const redrawn = async (change, shows, arg) => {
  await p.evaluate(() => (window.__lines = [...document.querySelectorAll('.sheet > .line')]));
  await change();
  await p.waitForFunction(shows, arg, { timeout: 15000 });
  return p.evaluate(() => [...document.querySelectorAll('.sheet > .line')].flatMap((l, i) => (window.__lines.includes(l) ? [] : [i])));
};
const starts = before.map((_, i) => before.slice(0, i).reduce((a, n) => a + n, 0));
const noteAt = (bar, voice = 0, i = 0) => p.evaluate(({ bar, voice, i }) => Object.values(__model.doc.score.measures[bar].voices)[voice][i].id, { bar, voice, i });
const id = await noteAt(starts[4] + 1, 0, 1);
const pitchOf = (id) => p.evaluate((id) => __core.toMidi(__core.locateEvent(__model.doc.score, id).event.pitches[0]), id);
const was = await pitchOf(id);
const y = () => p.evaluate((id) => document.getElementById(id).querySelector('.notehead').getBoundingClientRect().y, id);

await p.evaluate((id) => { __model.selectEvent(id); __model.revealSeq++; }, id);
await p.evaluate((id) => document.getElementById(id).scrollIntoView({ block: 'center' }), id);
const y0 = await y();
await p.evaluate(() => { window.__moves = 0; new MutationObserver((l) => l.forEach((m) => (window.__moves += m.addedNodes.length))).observe(document.querySelector('.sheet'), { childList: true }); });
let changed = await redrawn(() => p.keyboard.press('Control+ArrowUp'), ([was, id]) => !window.__lines.includes(document.getElementById(id).closest('.line')) && __core.toMidi(__core.locateEvent(__model.doc.score, id).event.pitches[0]) !== was, [was, id]);
check('changing a note draws its line again and no other', changed.join() === '4', changed.join());
check('and the note moves up on screen, still selected', (await y()) < y0 && (await p.evaluate((id) => document.getElementById(id).classList.contains('ev-selected'), id)));
check('and only that line is put on the page: those below are not moved', (await p.evaluate(() => window.__moves)) === 1, String(await p.evaluate(() => window.__moves)));
check('the lines still hold the same bars', (await lines()).join() === before.join());

// clicking and dragging on the redrawn line
const other = await noteAt(starts[4] + 2, 1, 2);
const centre = async (id) => { const r = await p.locator(`[id="${other === id ? other : id}"] .notehead`).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
let at = await centre(other);
await p.mouse.click(at.x, at.y);
check('a note on it can be picked with the mouse', (await p.evaluate(() => __model.selectedEventId)) === other);
const lower = await pitchOf(other);
await p.mouse.move(at.x, at.y); await p.mouse.down(); await p.mouse.move(at.x, at.y - 20, { steps: 5 }); await p.mouse.up();
await p.waitForTimeout(600);
check('and dragged to another pitch', (await pitchOf(other)) > lower);

// the note tool, far down the score
const far = await noteAt(starts.at(-2) + 1, 2, 3);
await p.evaluate((id) => document.getElementById(id).scrollIntoView({ block: 'center' }), far);
await p.evaluate(() => __model.setTool('select')); 
at = await centre(far);
await p.mouse.move(at.x, at.y - 12);
await p.waitForSelector('#ghost-layer .ghost-label');
check('the note tool shows where it would write, far down the score', await p.evaluate(({ x, y }) => { const r = document.querySelector('#ghost-layer ellipse').getBoundingClientRect(); return Math.abs(r.x + r.width / 2 - x) < 20 && Math.abs(r.y + r.height / 2 - (y - 12)) < 10; }, at));
await p.evaluate(() => __model.setTool('select')); 

// a slur from one line to the next is drawn on both
const from = await noteAt(starts[6] - 1, 0, 2);
const to = await noteAt(starts[6], 0, 1);
changed = await redrawn(() => p.evaluate(({ from, to }) => { __model.selectEvent(from); __model.selectEvent(to); __model.doc.execute({ type: 'batch', commands: [[from, { slurStart: true }], [to, { slurStop: true }]].map(([id, patch]) => ({ type: 'replaceEvent', eventId: id, event: { ...__core.locateEvent(__model.doc.score, id).event, ...patch } })) }); }, { from, to }),
  () => document.querySelectorAll('.sheet g.slur').length >= 2);
check('a slur across a line break is drawn on both lines', await p.evaluate(() => [...document.querySelectorAll('.sheet > .line')].flatMap((l, i) => (l.querySelector('g.slur') ? [i] : [])).join() === '5,6'));

// bars added at the end
const count = (await lines()).length;
await p.evaluate(() => { for (let i = 0; i < 6; i++) __model.addBar(); });
await p.waitForFunction((n) => document.querySelectorAll('.sheet g.measure').length === n, BARS + 6, { timeout: 15000 });
const after = await lines();
check('bars added at the end fill the last line and then start a new one', after.length > count && Math.max(...after) <= Math.max(...before) + 1 && after.reduce((a, n) => a + n, 0) === BARS + 6 && after.slice(0, count - 1).join() === before.slice(0, count - 1).join(), after.join());

// drawn a line at a time, the page matches a fresh layout of the same score
const picture = () => p.evaluate(() => [...document.querySelectorAll('.sheet > .line')].slice(0, 7).map((l) => ({
  height: Math.round(l.getBoundingClientRect().height),
  notes: [...l.querySelectorAll('g.note .notehead use')].map((u) => { const r = u.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y - l.getBoundingClientRect().y)]; }),
})));
const kept = await picture();
await p.evaluate(() => __model.doc.execute({ type: 'renamePart', partId: __model.doc.score.parts[0].id, name: 'Soprano ' }));
await p.waitForTimeout(1500);
const fresh = await picture();
const worst = (pick) => Math.max(...kept.map((l, i) => pick(l, fresh[i])));
check('each line has the notes where a fresh layout puts them', worst((a, b) => (a.notes.length === b.notes.length ? Math.max(...a.notes.map(([x, y], j) => Math.max(Math.abs(x - b.notes[j][0]), Math.abs(y - b.notes[j][1])))) : 999)) <= 6, String(worst((a, b) => (a.notes.length === b.notes.length ? Math.max(...a.notes.map(([x, y], j) => Math.max(Math.abs(x - b.notes[j][0]), Math.abs(y - b.notes[j][1])))) : 999))));
check('and takes the same height', worst((a, b) => Math.abs(a.height - b.height)) <= 8, String(worst((a, b) => Math.abs(a.height - b.height))));

// deleting bars near the end: what is left of two short lines goes back onto one
const whole = await lines();
const penultimate = whole.slice(0, -2).reduce((a, n) => a + n, 0);
const last = penultimate + whole.at(-2);
const cut = async (from, count) => {
  const n = await p.evaluate(() => __model.doc.score.measures.length);
  await p.evaluate(({ from, count }) => __model.doc.execute({ type: 'deleteMeasures', measureIds: __model.doc.score.measures.slice(from, from + count).map((m) => m.id) }), { from, count });
  await p.waitForFunction((n) => document.querySelectorAll('.sheet g.measure').length === n, n - count, { timeout: 15000 });
};
await cut(last, whole.at(-1) - 2);
await cut(penultimate, whole.at(-2) - 2);
const joinedUp = await lines();
check('short lines left by deleting bars are put together', joinedUp.length === whole.length - 1 && joinedUp.at(-1) === 4, `${whole.join()} -> ${joinedUp.join()}`);

check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await b.close();
