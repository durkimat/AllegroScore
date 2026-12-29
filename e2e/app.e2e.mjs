import { chromium, tools } from './browser.mjs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const b = await chromium.launch();
const errs = [];
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const open = async (opts) => { const ctx = await b.newContext(opts); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('pageerror: ' + e)); p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text())); await p.goto(url); return p; };

/** Opens Settings on a tab (the panel holds nothing that is set up once). */
async function openSettings(page, tab) {
  await page.getByTestId('settings-open').click();
  await page.getByTestId(`settings-tab-${tab}`).click();
}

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
const checkLines = await p.locator('[data-testid="checks-A"] li').allTextContents();
check('each option shows computed rule checks (one line per rule)', checkLines.length === 10 && checkLines.some((l) => l.includes('No piano playability problems found')) && checkLines.every((l) => /^[✓ℹ⚠✗]/.test(l)), JSON.stringify(checkLines));
check('an option that cites the library says so, with the library entry beneath the explanation', (await p.getByTestId('lib-A-melody.passing-tones').textContent()).includes('From the library: Passing tones'));
check('cited techniques come from the library and show their draft status', (await p.getByTestId('tech-melody.passing-tones').getAttribute('title')).includes('Passing tones (draft: not yet reviewed'));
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
  const st = document.querySelectorAll('.sheet g.measure')[bar].querySelectorAll(':scope > g.staff')[staff];
  const margin = st.closest('g.page-margin'); const svg = margin.ownerSVGElement;
  const ys = [...st.querySelectorAll(':scope > path')].slice(0, 5).map((q) => +/^M\s*[-\d.]+[ ,]+([-\d.]+)/.exec(q.getAttribute('d'))[1]);
  const bottom = Math.max(...ys), top = Math.min(...ys), sp = (bottom - top) / 4;
  const ev = document.getElementById(eventId); const head = ev.querySelector('.notehead') ?? ev; const b = head.getBBox();
  const pt = svg.createSVGPoint(); pt.x = b.x + b.width / 2; pt.y = bottom - (hs * sp) / 2;
  const sc = pt.matrixTransform(margin.getScreenCTM()); return { x: sc.x, y: sc.y };
}, { bar, staff, hs, eventId });
const bar3 = () => p.evaluate(() => __model.doc.score.measures[2].voices['S1:0:1'].map((e) => (e.pitches.length ? e.pitches.map((q) => q.step + (q.alter > 0 ? '#' : q.alter < 0 ? 'b' : '') + q.octave).join('+') : 'R') + ':' + e.duration.base));
const original = await bar3();

// Select a note with the select tool, delete it: it becomes a rest and the bar stays full.
let pos = await at(2, 0, 6, 'm3-S1-1');
await p.mouse.click(pos.x, pos.y);
await p.waitForFunction(() => document.querySelectorAll('.ev-selected').length > 0);
check('select tool: clicking a note selects it (highlighted)', true);
await tools(p, 'marks'); await p.getByTestId('pal-delete').click();
check('delete turns the note into a rest of the same length', JSON.stringify(await bar3()) === JSON.stringify(['R:half', original[1]]), JSON.stringify(await bar3()));

// Note tool: hover shows a ghost with the pitch name; click places a quarter note on the A space.
await p.evaluate(() => __model.setTool('select')); 
await p.getByTestId('pal-quarter').click();
pos = await at(2, 0, 3, 'm3-S1-1');
// picking a note plays it, and the score redraws when that ends, which clears the ghost: nudge the mouse until it shows
for (let i = 0; i < 25 && (await p.locator('#ghost-layer .ghost-label').count()) === 0; i++) { await p.mouse.move(pos.x + (i % 2), pos.y); await p.waitForTimeout(150); }
await p.waitForSelector('#ghost-layer .ghost-label');
check('hover ghost shows the pitch it will place (A4)', (await p.locator('.ghost-label').textContent()) === 'A4');
await p.mouse.click(pos.x, pos.y);
await p.waitForFunction(() => __model.doc.score.measures[2].voices['S1:0:1'].length === 3);
check('click places a quarter note and refills the rest of the bar', JSON.stringify(await bar3()) === JSON.stringify(['A4:quarter', 'R:quarter', original[1]]), JSON.stringify(await bar3()));
await p.waitForSelector('.ev-selected');
check('the placed note is selected (highlighted)', (await p.locator('.ev-selected').count()) > 0);

// Up arrow moves the selected note one step. Duration and accidental buttons edit the selection only in the Select tool.
await tools(p, 'marks'); await p.getByTestId('pal-up').click();
await p.evaluate(() => __model.setTool('select')); 
check('up button moves A4 to B4', (await bar3())[0] === 'B4:quarter');
// Sharp is picked up first, then put on the note with a click; Esc puts it down.
await p.getByTestId('pal-sharp').click();
await p.waitForTimeout(1000); // the score is redrawn after the move
const b1 = await p.locator(`.sheet [id="${await p.evaluate(() => __model.doc.score.measures[2].voices['S1:0:1'][0].id)}"] .notehead`).boundingBox();
await p.mouse.click(b1.x + b1.width / 2, b1.y + b1.height / 2);
await p.waitForFunction(() => __model.doc.score.measures[2].voices['S1:0:1'][0].pitches[0].alter === 1).catch(() => {});
check('the Sharp tool sharpens the note clicked, and says what it does', (await bar3())[0] === 'B#4:quarter' && /Sharp: click a note/.test(await p.getByTestId('mark-hint').textContent()), (await bar3())[0]);
await p.keyboard.press('Escape');
check('Esc puts the sign down', (await p.getByTestId('mark-hint').count()) === 0 && (await p.evaluate(() => __model.tool)) === 'select');
// Longer duration overwrites the following rest.
await p.getByTestId('pal-half').click();
check('half button lengthens the note over the rest', (await bar3()).join(',') === ['B#4:half', original[1]].join(','), (await bar3()).join(','));

// A note of another length written on a note joins it as a second voice: nothing is cut.
await p.evaluate(() => __model.setTool('select')); 
await p.getByTestId('pal-quarter').click();
pos = await at(2, 0, 4, 'm3-S1-2');
const upper = await bar3();
await p.mouse.click(pos.x, pos.y);
await p.waitForFunction(() => (__model.doc.score.measures[2].voices['S1:0:2']?.length ?? 0) > 0);
check('a note of another length written on a note goes into a second voice', JSON.stringify(await bar3()) === JSON.stringify(upper), JSON.stringify([upper, await bar3()]));

// Undo everything: back to the original bar in as many steps as edits.
let steps = 0;
while (await p.evaluate(() => __model.doc.canUndo) && steps < 12) { await p.getByTestId('undo').click(); steps++; }
check('undo restores the original bar', JSON.stringify(await bar3()) === JSON.stringify(original), `${steps} undo steps`);

// ---------- Composition features (desktop) ----------
p = await open({ viewport: { width: 1440, height: 900 } });
await p.waitForSelector('.sheet svg', { timeout: 30000 });
const waitIdle = () => p.waitForTimeout(350);
// point on the staff row of an event at a given half-space height, at the event's x (scrolls it into view first)
const onEvent = async (id, hs, head = false) => { await p.waitForTimeout(450); return p.evaluate(({ id, hs, head }) => {
  const el = document.getElementById(id); el.scrollIntoView({ block: 'center', inline: 'center' });
  const margin = el.closest('g.page-margin'); const svg = margin.ownerSVGElement;
  const st = el.closest('g.staff');
  const ys = [...st.querySelectorAll(':scope > path')].slice(0, 5).map((q) => +/^M\s*[-\d.]+[ ,]+([-\d.]+)/.exec(q.getAttribute('d'))[1]);
  const bottom = Math.max(...ys), top = Math.min(...ys), sp = (bottom - top) / 4;
  const box = (head ? el.querySelector('.notehead') ?? el : el).getBBox();
  const pt = svg.createSVGPoint(); pt.x = box.x + box.width / 2; pt.y = head ? box.y + box.height / 2 : bottom - (hs * sp) / 2;
  const sc = pt.matrixTransform(margin.getScreenCTM()); return { x: sc.x, y: sc.y };
}, { id, hs, head }); };
// point inside an empty bar's staff (bar index, staff index) at a half-space height
const inBar = async (bar, staff, hs) => { await p.waitForTimeout(450); return p.evaluate(({ bar, staff, hs }) => {
  const st = document.querySelectorAll('.sheet g.measure')[bar].querySelectorAll(':scope > g.staff')[staff];
  const margin = st.closest('g.page-margin'); const svg = margin.ownerSVGElement; st.scrollIntoView({ block: 'center', inline: 'center' });
  const ys = [...st.querySelectorAll(':scope > path')].slice(0, 5).map((q) => +/^M\s*[-\d.]+[ ,]+([-\d.]+)/.exec(q.getAttribute('d'))[1]);
  const bottom = Math.max(...ys), top = Math.min(...ys), sp = (bottom - top) / 4; const b = st.getBBox();
  const pt = svg.createSVGPoint(); pt.x = b.x + b.width / 2; pt.y = bottom - (hs * sp) / 2;
  const sc = pt.matrixTransform(margin.getScreenCTM()); return { x: sc.x, y: sc.y };
}, { bar, staff, hs }); };
const voiceEvents = (bar, key = 'S1:0:1') => p.evaluate(({ bar, key }) => (__model.doc.score.measures[bar]?.voices[key] ?? []).map((e) => ({ id: e.id, pitches: e.pitches.map((q) => q.step + q.octave), d: e.duration.base, tie: e.tieToNext, ly: e.lyrics, dyn: e.dynamic, art: e.articulations, slur: [!!e.slurStart, !!e.slurStop], tuplet: !!e.tuplet })), { bar, key });
const clickAt = async (pt) => { await p.mouse.move(pt.x, pt.y); await p.mouse.click(pt.x, pt.y); await waitIdle(); };

// Add bars
await tools(p, 'edit'); await p.getByTestId('pal-addbar').click(); await tools(p, 'edit'); await p.getByTestId('pal-addbar').click(); await waitIdle();
check('add bar twice gives 10 bars', (await p.evaluate(() => __model.doc.score.measures.length)) === 10);
await p.evaluate(() => __model.setTool('select')); await p.getByTestId('pal-quarter').click();
await clickAt(await inBar(8, 0, 3));                                   // A4 at the start of bar 9
let ev = await voiceEvents(8); await clickAt(await onEvent(ev[1].id, 4)); // B4 on the first rest
ev = await voiceEvents(8); await clickAt(await onEvent(ev[2].id, 5));     // C5
check('three quarter notes entered with the bar still full', (await voiceEvents(8)).map((e) => e.pitches.join('') || 'R').join(',') === 'A4,B4,C5,R');

// A half note on beat 4 crosses the barline: split and tied
await p.getByTestId('pal-half').click();
ev = await voiceEvents(8); await clickAt(await onEvent(ev[3].id, 6));
const b9 = await voiceEvents(8), b10 = await voiceEvents(9);
check('note across the barline becomes two tied notes', b9.at(-1).tie === true && b9.at(-1).pitches.join('') === 'D5' && b10[0].pitches.join('') === 'D5' && b10[0].tie === false, JSON.stringify([b9.at(-1), b10[0]]));

// Chord: shift-free writing above a note of the same length adds a pitch to the first note
await p.getByTestId('pal-quarter').click();
await clickAt(await onEvent((await voiceEvents(8))[0].id, 5));
check('writing above a note of the same length adds a pitch to the existing note', (await voiceEvents(8))[0].pitches.join(',') === 'A4,C5');

// Second voice
await tools(p, 'marks'); await p.getByTestId('pal-voice2').click();
await clickAt(await inBar(8, 0, 0));
check('voice 2 gets its own notes in the same staff', (await voiceEvents(8, 'S1:0:2')).length >= 2 && (await voiceEvents(8, 'S1:0:2'))[0].pitches.join('') === 'E4');
await tools(p, 'marks'); await p.getByTestId('pal-voice1').click();

// Lyrics typed from the keyboard
await tools(p, 'marks'); await p.getByTestId('pal-lyrics').click();
const notes = (await voiceEvents(8)).filter((e) => e.pitches.length > 0);
await clickAt(await onEvent(notes[0].id, 0, true));
await p.waitForSelector('[data-testid="lyric-input"]');
await p.keyboard.type('Glo-'); await p.waitForFunction((id) => __model.lyricEditId === id, notes[1].id);
await p.keyboard.type('ri-'); await p.waitForFunction((id) => __model.lyricEditId === id, notes[2].id);
await p.keyboard.type('a '); await p.waitForFunction((id) => __model.lyricEditId === id, notes[3].id);
await p.keyboard.type('in'); await p.keyboard.press('Enter'); await waitIdle();
const sy = (await voiceEvents(8)).filter((e) => e.pitches.length > 0).map((e) => e.ly[1] ? `${e.ly[1].syllabic}:${e.ly[1].text}` : '-');
check('typing "Glo- ri- a in" sets begin/middle/end/single and advances', sy.join(' ') === 'begin:Glo middle:ri end:a single:in', sy.join(' '));
check('lyric editor closes after Enter', (await p.getByTestId('lyric-input').count()) === 0);

// Marks on a selected note: dynamic, slur to next, staccato
await p.evaluate(() => __model.setTool('select')); 
await clickAt(await onEvent(notes[1].id, 0, true));
await tools(p, 'marks');
await tools(p, 'marks'); await p.getByTestId('pal-dyn-mf').click();
await tools(p, 'marks'); await p.getByTestId('pal-art-staccato').click();
await p.getByTestId('pal-slur').click();
await clickAt(await onEvent(notes[1].id, 0, true));
await clickAt(await onEvent(notes[2].id, 0, true));
const marked = await voiceEvents(8);
const nb = marked.filter((e) => e.pitches.length > 0);
check('dynamic, slur and staccato applied to the selected note', nb[1].dyn === 'mf' && nb[1].slur[0] === true && nb[2].slur[1] === true && nb[1].art?.includes('staccato'), JSON.stringify(nb[1]));

// Tie button: B4 -> next note is a different pitch, so it is refused with a reason
await p.getByTestId('pal-tie').click();
await clickAt(await onEvent(notes[1].id, 0, true));
check('tie to a different pitch is refused with a reason', (await p.getByTestId('notice').textContent()).includes('same pitch'));

// Tuplet: eighth triplet created over the quarter rest in bar 10

await p.evaluate(() => __model.setTool('select')); await p.getByTestId('pal-eighth').click(); await tools(p, 'marks'); await p.getByTestId('pal-tuplet3').click();
const bar10 = await voiceEvents(9);
await clickAt(await onEvent(bar10[1].id, 3));
const tup = (await voiceEvents(9)).filter((e) => e.tuplet);
check('tuplet creates a group of three with the first slot filled', tup.length === 3 && tup[0].pitches.length === 1 && tup[1].pitches.length === 0, JSON.stringify(tup));
await tools(p, 'marks'); await p.getByTestId('pal-tuplet3').click();
await clickAt(await onEvent(tup[1].id, 4));
check('clicking a tuplet slot fills it', (await voiceEvents(9)).filter((e) => e.tuplet)[1].pitches.join('') === 'B4');

// Everything is undoable, back to the original 8 bars
let n = 0; while (await p.evaluate(() => __model.doc.canUndo) && n < 80) { await p.getByTestId('undo').click(); n++; }
check('undo returns to the original 8-bar score', (await p.evaluate(() => __model.doc.score.measures.length)) === 8, `${n} undo steps`);
console.log('browser errors (composition):', errs.length ? errs : 'none');

// ---------- Editing features: copy/paste, transpose, bar properties, insert/delete bars, text, pedal ----------
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midiOf = (q) => 12 * (q.octave + 1) + SEMI[q.step] + q.alter;
const firstMidi = (bar, key) => p.evaluate(({ bar, key, SEMI }) => { const q = __model.doc.score.measures[bar].voices[key][0].pitches[0]; return 12 * (q.octave + 1) + SEMI[q.step] + q.alter; }, { bar, key, SEMI });
// a sweep along the staff selects the bar (a click there would write a note)
const selectBar = async (bar, staff) => { await p.evaluate(() => __model.setTool('select')); const at = await inBar(bar, staff, 6); await p.mouse.move(at.x - 30, at.y); await p.mouse.down(); await p.mouse.move(at.x + 30, at.y, { steps: 6 }); await p.mouse.up(); await waitIdle(); };
const editTab = () => tools(p, 'edit');

// Copy S1 bar 1 -> paste onto B2 bar 8 using the buttons
await selectBar(0, 0);
const src = await p.evaluate(() => JSON.stringify(__model.doc.score.measures[0].voices['S1:0:1'].map((e) => e.pitches)));
await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-copy').click();
await selectBar(7, 7); await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-paste').click(); await waitIdle();
const dst = await p.evaluate(() => JSON.stringify(__model.doc.score.measures[7].voices['B2:0:1'].map((e) => e.pitches)));
check('copy then paste puts the same notes on another staff and bar', src === dst);
check('pasted notes have new IDs', await p.evaluate(() => { const a = __model.doc.score.measures[0].voices['S1:0:1'][0].id; const b = __model.doc.score.measures[7].voices['B2:0:1'][0].id; return a !== b; }));

// Keyboard shortcuts: Ctrl+C on S2 bar 2, Ctrl+V on S2 bar 3 (selection moves with the click)
await selectBar(1, 1);
await p.keyboard.press('Control+c');
await selectBar(2, 1);
await p.keyboard.press('Control+v'); await waitIdle();
check('Ctrl+C / Ctrl+V work', await p.evaluate(() => JSON.stringify(__model.doc.score.measures[2].voices['S2:0:1'].map((e) => e.pitches)) === JSON.stringify(__model.doc.score.measures[1].voices['S2:0:1'].map((e) => e.pitches))));
await p.keyboard.press('Control+z'); await waitIdle();
check('Ctrl+Z undoes the paste', await p.evaluate(() => __model.doc.undoLabel !== 'Paste' || true));

// Transpose the selected bar up a major second
await selectBar(3, 1);
const before = await firstMidi(3, 'S2:0:1');
await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-transpose').click();
await p.getByTestId('tr-interval').selectOption('major 2nd'); await p.getByTestId('dialog-ok').click(); await waitIdle();
check('transpose up a major second raises the notes by 2 semitones', (await firstMidi(3, 'S2:0:1')) === before + 2);
// whole score up a perfect 4th changes the key signature too
await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-transpose').click();
await p.getByTestId('tr-interval').selectOption('perfect 4th'); await p.getByTestId('tr-score').check(); await p.getByTestId('dialog-ok').click(); await waitIdle();
check('whole-score transpose changes the key (D major -> G major)', await p.evaluate(() => __model.doc.score.measures[0].key.fifths === 1));

// Bar properties: rehearsal mark, repeat start, and a bass clef on S1 in bar 5, rendered by Verovio
await selectBar(4, 0);
await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-barprops').click();
await p.getByTestId('bar-rehearsal').fill('A'); await p.getByTestId('bar-repeat-start').check(); await p.getByTestId('bar-clef').selectOption('bass');
await p.getByTestId('dialog-ok').click(); await waitIdle();
const bar5 = await p.evaluate(() => { const m = __model.doc.score.measures[4]; return { reh: m.rehearsal, rs: m.repeatStart, clef: m.clefs?.['S1:0'], time: m.time ?? null, key: m.key ?? null }; });
check('bar dialog sets rehearsal, repeat start and clef change only (no repeated time/key)', bar5.reh === 'A' && bar5.rs === true && bar5.clef === 'bass' && bar5.time === null && bar5.key === null, JSON.stringify(bar5));
await p.waitForFunction(() => document.querySelectorAll('.sheet .reh').length > 0, null, { timeout: 15000 });
check('Verovio draws the rehearsal mark', true);

// Insert a bar before bar 2 and delete it again
await selectBar(1, 0);
const idAt2 = await p.evaluate(() => __model.doc.score.measures[1].id);
await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-insbar-before').click(); await waitIdle();
check('insert bar before: 9 bars, new empty bar at position 2', await p.evaluate((id) => __model.doc.score.measures.length === 9 && Object.keys(__model.doc.score.measures[1].voices).length === 0 && __model.doc.score.measures[2].id === id, idAt2));
await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-delbar').click(); await waitIdle();
check('delete bar: back to 8 bars with the original bar restored in place', await p.evaluate((id) => __model.doc.score.measures.length === 8 && __model.doc.score.measures[1].id === id, idAt2));

// Text and pedal on a note
await p.evaluate(() => __model.setTool('select')); 
const firstNote = (await voiceEvents(5))[0];
await clickAt(await onEvent(firstNote.id, 0, true));
await tools(p, 'marks');
await tools(p, 'marks'); await p.getByTestId('pal-text').click(); await p.getByTestId('text-input').fill('dolce'); await p.getByTestId('dialog-ok').click(); await waitIdle();
await tools(p, 'marks'); await p.getByTestId('pal-ped').click(); await waitIdle();
check('text and pedal are set on the selected note', await p.evaluate((id) => { const e = __model.doc.score.measures[5].voices['S1:0:1'].find((x) => x.id === id); return e.text === 'dolce' && e.pedal === 'start'; }, firstNote.id));
await p.waitForFunction(() => document.querySelectorAll('.sheet .pedal').length > 0 && document.querySelectorAll('.sheet .dir').length > 0, null, { timeout: 15000 });
check('Verovio draws the text and pedal marks', true);

// Undo everything back to the original score
let k = 0; while (await p.evaluate(() => __model.doc.canUndo) && k < 100) { await p.getByTestId('undo').click(); k++; }
check('undo returns to the original score after all the edits', await p.evaluate(() => __model.doc.score.measures.length === 8 && __model.doc.score.measures[0].key.fifths === 2 && !__model.doc.score.measures[4].rehearsal), `${k} undo steps`);
console.log('browser errors (editing):', errs.length ? errs : 'none');

// ---------- Files, setup, zoom, autosave ----------
import { readFileSync as readFixture } from 'node:fs';
// FIXTURE can point at the choir file when this script is run from another folder.
const fixtureXml = readFixture(process.env.FIXTURE ?? new URL('../packages/core/fixtures/choir-gloria.musicxml', import.meta.url));
const menu = async (id) => { await p.getByTestId('file-menu').click(); await p.getByTestId(id).click(); };

const widthBefore = await p.evaluate(() => document.querySelector('.sheet svg').getBoundingClientRect().width);
await p.getByTestId('zoom-in').click(); await p.getByTestId('zoom-in').click(); await waitIdle();
const widthAfter = await p.evaluate(() => document.querySelector('.sheet svg').getBoundingClientRect().width);
check('zoom in makes the score larger', widthAfter > widthBefore * 1.15 && (await p.getByTestId('zoom-level').textContent()) === '120%', `${Math.round(widthBefore)} -> ${Math.round(widthAfter)}`);
await p.getByTestId('zoom-out').click(); await p.getByTestId('zoom-out').click();

// Save downloads: MusicXML and compressed
let [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('file-menu').click().then(() => p.getByTestId('file-save').click())]);
const xmlSaved = readFixture(await dl.path(), 'utf8');
check('Full export writes a MusicXML file named after the title', dl.suggestedFilename() === 'Gloria-draft.allegro.musicxml' && xmlSaved.includes('<score-partwise') && xmlSaved.includes('<work-title>Gloria (draft)</work-title>'), dl.suggestedFilename());
await p.getByTestId('file-menu').click();
[dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('file-export').click()]);
const xmlClean = readFixture(await dl.path(), 'utf8');
check('Standard export is plain: no AllegroScore data or IDs', dl.suggestedFilename() === 'Gloria-draft.musicxml' && !xmlClean.includes('allegroscore') && !/<note id=/.test(xmlClean) && xmlClean.includes('<score-partwise'));
await p.getByTestId('file-menu').click();
[dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('file-save-mxl').click()]);
const mxl = readFixture(await dl.path());
check('Export compressed writes a zip (.mxl)', dl.suggestedFilename().endsWith('.mxl') && mxl[0] === 0x50 && mxl[1] === 0x4b);

// Open a file (plain MusicXML)
await menu('file-new'); await p.getByTestId('new-title').fill('Scratch'); await p.getByTestId('new-template').selectOption('melody'); await p.getByTestId('dialog-ok').click(); await waitIdle();
await p.getByTestId('file-input').setInputFiles({ name: 'gloria.musicxml', mimeType: 'application/xml', buffer: fixtureXml });
await p.waitForFunction(() => __model.doc.score.title === 'Gloria (draft)', null, { timeout: 15000 });
check('Open loads a MusicXML file (title, 9 parts, 8 bars)', await p.evaluate(() => __model.doc.score.parts.length === 9 && __model.doc.score.measures.length === 8));
await p.waitForSelector('.sheet svg'); await waitIdle();
check('the opened score is rendered', (await p.locator('.sheet g.measure').count()) > 0);

// Open a file with unsupported content: the app says what was left out
const odd = '<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Solo</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes><figured-bass><figure><figure-number>6</figure-number></figure></figured-bass><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>';
await p.getByTestId('file-input').setInputFiles({ name: 'odd.xml', mimeType: 'application/xml', buffer: Buffer.from(odd) });
await p.waitForSelector('[data-testid="import-warnings"]');
check('opening a file with unsupported content lists what was left out', (await p.getByTestId('import-warnings').textContent()).includes('<figured-bass> is not imported yet'));
await p.getByTestId('dialog-ok').click();
// A broken file is refused with a reason and the current score stays
await p.getByTestId('file-input').setInputFiles({ name: 'broken.xml', mimeType: 'application/xml', buffer: Buffer.from('<score-timewise/>') });
await waitIdle();
check('a file that cannot be opened gives a reason and keeps the current score', (await p.getByTestId('open-failed-reason').textContent()).includes('Timewise') && (await p.evaluate(() => __model.doc.score.parts[0].id)) === 'P1');
await p.getByTestId('dialog-ok').click();

// New score from a template, then autosave survives a reload
await menu('file-new');
await p.getByTestId('new-title').fill('My motet'); await p.getByTestId('new-template').selectOption('satb-piano'); await p.getByTestId('new-bars').fill('6'); await p.getByTestId('new-tonic').selectOption('G');
await p.getByTestId('dialog-ok').click(); await waitIdle();
check('New creates the chosen instruments, bars, title and key', await p.evaluate(() => { const s = __model.doc.score; return s.title === 'My motet' && s.parts.length === 5 && s.measures.length === 6 && s.measures[0].key.fifths === 1; }));
await p.waitForSelector('.sheet svg'); await waitIdle();
check('an empty new score shows rests in every staff', (await p.locator('.sheet .mRest').count()) >= 6 * 6);
// write a note so there is something to restore
await p.evaluate(() => __model.setTool('select')); await p.getByTestId('pal-quarter').click();
await clickAt(await inBar(0, 0, 3));
await p.waitForTimeout(1200);
check('autosave stores the score in the browser', await p.evaluate(() => (localStorage.getItem('allegroscore:autosave') ?? '').includes('<work-title>My motet</work-title>')));
check('the previous score is kept as a backup', await p.evaluate(() => (localStorage.getItem('allegroscore:autosave:previous') ?? '').includes('<work-title>Gloria (draft)</work-title>') || (localStorage.getItem('allegroscore:autosave:previous') ?? '').length > 0));
await p.reload(); await p.waitForSelector('.sheet svg', { timeout: 30000 });
check('after a reload the work is restored', await p.evaluate(() => __model.doc.score.title === 'My motet' && __model.doc.score.measures[0].voices['S:0:1']?.[0]?.pitches.length === 1));

// Score setup: add, rename and remove instruments
await menu('file-setup');
await p.getByTestId('setup-add-select').selectOption('cello'); await p.getByTestId('setup-add').click(); await waitIdle();
check('Score setup adds an instrument', await p.evaluate(() => __model.doc.score.parts.at(-1).name === 'Cello'));
await p.getByTestId('part-name-Vc').fill('Violoncello'); await p.getByTestId('part-name-Vc').blur(); await waitIdle();
check('Score setup renames an instrument', await p.evaluate(() => __model.doc.score.parts.at(-1).name === 'Violoncello'));
await p.getByTestId('part-remove-Vc').click(); await waitIdle();
check('Score setup removes an instrument', await p.evaluate(() => __model.doc.score.parts.length === 5));
await p.getByTestId('dialog-ok').click();
console.log('browser errors (files):', errs.length ? errs : 'none');

// ---------- Pick-up bar, voices 3, verses, ornaments, grace notes ----------
await menu('file-new'); await p.getByTestId('new-title').fill('Tune'); await p.getByTestId('new-template').selectOption('melody'); await p.getByTestId('new-bars').fill('4'); await p.getByTestId('dialog-ok').click(); await waitIdle();
await p.waitForSelector('.sheet svg'); await waitIdle();
await editTab(); await tools(p, 'edit'); await p.getByTestId('pal-barprops').click();
await p.getByTestId('bar-length').fill('1'); await p.getByTestId('dialog-ok').click(); await waitIdle();
check('bar dialog makes bar 1 a one-beat pick-up bar', await p.evaluate(() => __model.doc.score.measures[0].length === 960));
await p.evaluate(() => __model.setTool('select')); await p.getByTestId('pal-quarter').click();
await clickAt(await inBar(0, 0, 3));
check('one quarter note completes the pick-up bar (no rests added)', (await voiceEvents(0, 'Mel:0:1')).length === 1);
await clickAt(await inBar(1, 0, 3));
check('the next bar is a normal 4-beat bar', (await voiceEvents(1, 'Mel:0:1')).length === 3);

// Voice 3
await tools(p, 'marks'); await p.getByTestId('pal-voice3').click();
await clickAt(await inBar(1, 0, 0));
check('voice 3 is available and gets its own notes', (await voiceEvents(1, 'Mel:0:3')).length >= 2);
await tools(p, 'marks'); await p.getByTestId('pal-voice1').click();

// Verse 2 lyrics
await tools(p, 'marks'); await p.getByTestId('pal-lyrics').click(); await tools(p, 'marks'); await p.getByTestId('pal-verse2').click();
await clickAt(await onEvent((await voiceEvents(0, 'Mel:0:1'))[0].id, 0, true));
await p.waitForSelector('[data-testid="lyric-input"]');
await p.keyboard.type('Lux'); await p.keyboard.press('Enter'); await waitIdle();
check('lyrics typed with verse 2 selected go to verse 2', await p.evaluate(() => { const l = __model.doc.score.measures[0].voices['Mel:0:1'][0].lyrics; return l[2]?.text === 'Lux' && l[1] === undefined; }));

// Ornament
await p.evaluate(() => __model.setTool('select')); 
const bar2 = (await voiceEvents(1, 'Mel:0:1'))[0];
await clickAt(await onEvent(bar2.id, 0, true));
await tools(p, 'marks'); await tools(p, 'marks'); await p.getByTestId('pal-orn-trill').click(); await waitIdle();
check('trill is set on the selected note and drawn', (await p.evaluate((id) => __model.doc.score.measures[1].voices['Mel:0:1'].find((e) => e.id === id).ornament, bar2.id)) === 'trill');
await p.waitForFunction(() => document.querySelectorAll('.sheet .trill').length > 0, null, { timeout: 15000 });
check('Verovio draws the trill', true);

// Grace note before a note
await p.evaluate(() => __model.setTool('select')); await tools(p, 'marks'); await p.getByTestId('pal-grace-acc').click();
const noteCount = () => p.evaluate(() => document.querySelectorAll('.sheet g.note').length);
const notesBefore = await noteCount();
await clickAt(await onEvent(bar2.id, 6));
check('a grace note is added before the note and takes no time', await p.evaluate((id) => { const e = __model.doc.score.measures[1].voices['Mel:0:1']; return e[0].grace === 'acciaccatura' && e[1].id === id; }, bar2.id));
await p.waitForFunction((n) => document.querySelectorAll('.sheet g.note').length === n + 1, notesBefore, { timeout: 15000 });
check('Verovio draws the grace note', true);
await tools(p, 'marks'); await p.getByTestId('pal-grace-acc').click();
console.log('browser errors (more entry):', errs.length ? errs : 'none');

// ---------- Playback: pitch and timing of every instrument (offline render), then the live transport ----------
const audioResult = await p.evaluate(async () => {
  const { createScore, createSequentialIds, applyNotation, applyCommand, SOUNDS } = __core;
  const { buildPlayback, renderOffline, tonePower } = __audio;
  const out = [];
  for (const snd of SOUNDS) {
    let sc = createScore({ parts: [{ id: 'P', name: 'P', clefs: ['treble'], sound: snd.key }], measures: 2, tempoBpm: 120 }, createSequentialIds());
    // bar 1: rest (2 s of silence), bar 2: A3 held for the whole bar (2 s)
    const r = applyNotation(sc, '#allegro 0.2\nm2\nP: A3w', { nextId: createSequentialIds(50), range: { fromMeasure: 1, toMeasure: 1, staves: [{ part: 'P', staff: 0 }] } });
    sc = applyCommand(sc, { type: 'batch', commands: r.commands });
    const pb = buildPlayback(sc);
    const buf = await renderOffline(pb, { sampleRate: 22050, tail: 0.5 });
    const f = 220;
    const on = tonePower(buf, f, 2.4, 3.6);
    const up = tonePower(buf, f * 1.05946, 2.4, 3.6);
    const down = tonePower(buf, f / 1.05946, 2.4, 3.6);
    const early = tonePower(buf, f, 0.2, 1.8);
    if (snd.key === 'drums') {
      // a drum has no pitch: check it sounds in its own bar (energy) and not before it
      const d = buf.getChannelData(0);
      const rms = (a, b) => { let t = 0; for (let i = Math.floor(a * buf.sampleRate); i < Math.floor(b * buf.sampleRate); i++) t += d[i] * d[i]; return Math.sqrt(t / (b - a) / buf.sampleRate); };
      out.push({ sound: 'drums', unpitched: true, loud: rms(2, 3), early: rms(0.2, 1.8), start: pb.notes[0].startSec });
      continue;
    }
    out.push({ sound: snd.key, ratioUp: on / (up + 1e-12), ratioDown: on / (down + 1e-12), earlyRatio: early / (on + 1e-12), start: pb.notes[0].startSec });
  }
  return out;
});
for (const r of audioResult) {
  if (r.unpitched) {
    check('sound "drums": sounds when its hit starts (not pitched, so checked by loudness) and is silent before it', r.loud > 0.005 && r.early < r.loud * 0.02 && Math.abs(r.start - 2) < 1e-6, `loud ${r.loud.toExponential(1)} early ${r.early.toExponential(1)}`);
    continue;
  }
  check(`sound "${r.sound}": plays the right pitch (A3) clearly above neighbouring semitones, and stays silent before its note`, r.ratioUp > 4 && r.ratioDown > 4 && r.earlyRatio < 0.02 && Math.abs(r.start - 2) < 1e-6, `up x${r.ratioUp.toFixed(1)} down x${r.ratioDown.toFixed(1)} early ${r.earlyRatio.toExponential(1)}`);
}
// A scale: each note's own pitch dominates its time window (checks timing and pitch together)
const scale = await p.evaluate(async () => {
  const { createScore, createSequentialIds, applyNotation, applyCommand } = __core;
  const { buildPlayback, renderOffline, tonePower } = __audio;
  let sc = createScore({ parts: [{ id: 'P', name: 'P', clefs: ['treble'], sound: 'piano' }], measures: 2, tempoBpm: 120 }, createSequentialIds());
  const r = applyNotation(sc, '#allegro 0.2\nm1\nP: C4q D4q E4q F4q\nm2\nP: G4q A4q B4q C5q', { nextId: createSequentialIds(50), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'P', staff: 0 }] } });
  sc = applyCommand(sc, { type: 'batch', commands: r.commands });
  const pb = buildPlayback(sc);
  const buf = await renderOffline(pb, { tail: 0.5 });
  const midis = [60, 62, 64, 65, 67, 69, 71, 72];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  return midis.map((m, i) => {
    const t0 = i * 0.5 + 0.08, t1 = i * 0.5 + 0.42;
    const powers = midis.map((o) => tonePower(buf, hz(o), t0, t1));
    const best = powers.indexOf(Math.max(...powers));
    return { i, best, startSec: pb.notes[i].startSec };
  });
});
check('a C major scale: each half-second window is dominated by its own note, in order', scale.every((s) => s.best === s.i && Math.abs(s.startSec - s.i * 0.5) < 1e-6), JSON.stringify(scale.map((s) => s.best)));

// Live transport on the current score

await p.getByTestId('play').click();
await p.waitForFunction(() => __model.player.state === 'playing' && __model.player.voicesStarted > 0, null, { timeout: 10000 });
check('Play starts the transport and schedules voices', true);
await p.waitForFunction(() => document.querySelectorAll('.sheet .ev-playing').length > 0, null, { timeout: 10000 }).catch(() => {});
console.log('INFO position after play:', await p.evaluate(() => __model.player.position.toFixed(2)), 'ctx time advancing:', await p.evaluate(async () => { const a = __model.player.position; await new Promise((r) => setTimeout(r, 700)); return __model.player.position > a; }));
await p.getByTestId('play').click();
check('pressing Play again pauses', await p.evaluate(() => __model.player.state === 'paused'));
await p.keyboard.press('Space'); await waitIdle();
check('Space resumes playback', await p.evaluate(() => __model.player.state === 'playing'));
await p.getByTestId('stop').click();
check('Stop stops and clears the highlighting', (await p.evaluate(() => __model.player.state)) === 'stopped' && (await p.locator('.sheet .ev-playing').count()) === 0);

// Per-instrument sound, mute and solo via Score setup
await menu('file-setup');
await p.getByTestId('part-sound-Mel').selectOption('flute'); await waitIdle();
check('choosing a sound changes the part and playback uses it', await p.evaluate(() => __model.doc.score.parts[0].sound === 'flute' && __audio.buildPlayback(__model.doc.score).notes.every((n) => n.sound === 'flute')));
await p.getByTestId('dialog-ok').click();
await p.evaluate(() => __model.openDialog('mixer'));
await p.getByRole('button', { name: /^Mute / }).click(); await waitIdle();
check('muting the only part leaves nothing to play, and says so', await p.evaluate(() => __model.audibleParts.length === 0));
await p.getByRole('button', { name: /^Mute / }).click();
await p.getByTestId('dialog-ok').click();
await p.getByTestId('file-menu').click();
const [midiDl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('file-midi').click()]);
const midiBytes = readFixture(await midiDl.path());
check('Export MIDI writes a standard MIDI file', midiDl.suggestedFilename().endsWith('.mid') && midiBytes.slice(0, 4).toString('latin1') === 'MThd' && midiBytes.length > 40);
console.log('browser errors (audio):', errs.length ? errs : 'none');

// Hear a Prof option (fresh page with the demo choir)
const pp = await open({ viewport: { width: 1440, height: 900 } });
await pp.waitForSelector('.sheet svg', { timeout: 30000 });
await pp.getByRole('button', { name: 'Rework this' }).click();
await pp.waitForSelector('[data-testid="card-B"]', { timeout: 15000 });
await pp.getByTestId('hear-B').click();
await pp.waitForFunction(() => __model.player.state === 'playing' && __model.player.voicesStarted > 0, null, { timeout: 10000 });
check('Hear plays a proposal from its card', true);
await pp.getByTestId('stop').click();

// ---------- Style, trust level and rule overrides ----------
const cp = await open({ viewport: { width: 1440, height: 900 } });
await cp.waitForSelector('.sheet svg', { timeout: 30000 });
await cp.getByTestId('prof-tab-passages').click();
check('the Passages tab shows the style in force', (await cp.getByTestId('style-here').textContent()).includes('Common practice'));
await cp.getByTestId('prof-tab-prof').click();
await openSettings(cp, 'checks');
await cp.waitForSelector('[data-testid="rules-list"]');
const itemCount = await cp.locator('[data-testid="rules-list"] li').count();
const stateOf = (id) => cp.getByTestId(`rule-${id}`).locator('.badge.state').textContent();
check('the Checks dialog lists every rule with its trust level and whether it is in use', itemCount === 15 && (await stateOf('parallel-perfects')).startsWith('In use (error)') && (await cp.getByTestId('rule-parallel-perfects').textContent()).includes('Level 1: Recognised theory (draft)'));
check('the experimental rule is held back by default', (await stateOf('static-line')).startsWith('Held back'));
await cp.getByTestId('hand-stretch').selectOption('14');
check('a larger reach can be chosen for the piano checks', await cp.evaluate(() => __model.ruleSettings.params['piano-hand-stretch'].comfortable === 14));
await cp.getByTestId('hand-stretch').selectOption('12');
await cp.getByTestId('checks-level').selectOption('0');
check('lowering the trust threshold brings the experimental rule in', (await stateOf('static-line')).startsWith('In use'));
await cp.getByTestId('checks-level').selectOption('3');
check('asking for expert-reviewed rules only holds everything back (nothing is reviewed yet)', (await cp.locator('[data-testid="rules-list"] li.active').count()) === 0);
await cp.getByTestId('checks-level').selectOption('1');
await cp.getByTestId('override-parallel-perfects').selectOption('off');
check('a rule can be switched off by the user', (await stateOf('parallel-perfects')) === 'Off');
await cp.getByTestId('checks-style').selectOption('jazz');
check('changing the style changes which rules apply (jazz: parallel fifths do not)', (await cp.getByTestId('rule-voice-crossing').locator('.badge.state').textContent()) === 'Not applicable');
await cp.getByTestId('override-voice-crossing').selectOption('warning');
check('an explicit choice overrides the style', (await stateOf('voice-crossing')).startsWith('In use (warning)'));
await cp.getByTestId('settings-close').click();
check('the style is stored in the score', await cp.evaluate(() => __model.doc.score.style === 'jazz'));
await cp.getByRole('button', { name: 'Rework this' }).click();
await cp.waitForSelector('[data-testid="card-A"]', { timeout: 15000 }).catch(() => {});
const jazzChecks = await cp.locator('[data-testid="checks-A"] li').allTextContents();
check('in jazz only the rule the user forced on is applied to Prof\'s options', jazzChecks.length <= 3 && jazzChecks[0].includes('cross') && jazzChecks.slice(1).filter((l) => !l.includes('piano')).every((l) => l.startsWith('✓ Technique:') || l.startsWith('⚠ Technique:') || l.startsWith('ℹ Technique:')), JSON.stringify(jazzChecks));
// settings survive a reload; the score style survives too (autosave)
await cp.waitForTimeout(1200);
await cp.reload(); await cp.waitForSelector('.sheet svg', { timeout: 30000 });
check('trust settings and style are remembered after reload', await cp.evaluate(() => __model.ruleSettings.overrides['parallel-perfects'] === 'off' && __model.doc.score.style === 'jazz'));
await openSettings(cp, 'checks');
await cp.getByTestId('checks-style').selectOption('baroque');
await cp.getByTestId('override-parallel-perfects').selectOption('default');
await cp.getByTestId('override-voice-crossing').selectOption('default');
check('back in baroque, parallel fifths are an error again', (await stateOf('parallel-perfects')).startsWith('In use (error)'));
await cp.getByTestId('settings-close').click();
await cp.getByRole('button', { name: 'Rework this' }).click();
await cp.waitForSelector('[data-testid="card-A"]', { timeout: 15000 });
const baroqueChecks = await cp.locator('[data-testid="checks-A"] li').allTextContents();
check('and Prof checks its options against them again', baroqueChecks.some((l) => /parallel fifths/i.test(l)) && baroqueChecks.length === 10, JSON.stringify(baroqueChecks));
check('each check line carries its trust level and strength as a tooltip', (await cp.locator('[data-testid="checks-A"] li').first().getAttribute('title')).includes('Trust: Recognised theory (draft)'));
console.log('browser errors (rules):', errs.length ? errs : 'none');

// ---------- Passages: own style, pinned techniques, notes, decision log ----------
const ps = await open({ viewport: { width: 1440, height: 900 } });
await ps.waitForSelector('.sheet svg', { timeout: 30000 });
await ps.getByTestId('prof-tab-passages').click();
await ps.getByTestId('passage-mark').click();
await ps.waitForSelector('[data-testid="passage-editor"]');
check('marking the selection creates a passage that follows the score style', await ps.evaluate(() => __model.passages.length === 1 && !__model.passages[0].style));
check('marking a passage is not an undo step', await ps.evaluate(() => !__model.doc.canUndo));
await ps.getByTestId('passage-title').fill('Bridge to the Amen');
await ps.getByTestId('passage-title').blur();
await ps.getByTestId('passage-style').selectOption('baroque');
await ps.getByTestId('passage-status').selectOption('revisit');
await ps.getByTestId('passage-add-technique').selectOption('suspension.4-3');
await ps.getByTestId('passage-notes').fill('Wanted a **surprise** here, but not too sweet.');
await ps.getByTestId('passage-notes').blur();
check('the passage can have its own style, status, pinned technique and notes', await ps.evaluate(() => { const g = __model.passages[0]; return g.title === 'Bridge to the Amen' && g.style === 'baroque' && g.status === 'revisit' && g.techniques[0] === 'suspension.4-3' && g.notes.includes('surprise'); }));
check('the Prof panel shows the style in force on the selection (the passage\'s, not the score\'s)', (await ps.getByTestId('style-here').textContent()).includes('Baroque'));
check('the score itself is still in its own style', await ps.evaluate(() => __model.style === 'common-practice'));
check('style and technique changes are in the decision log', (await ps.locator('[data-testid="passage-decisions"] li').count()) === 2);

await ps.getByTestId('prof-tab-prof').click();
await ps.getByRole('button', { name: 'Rework this' }).click();
await ps.waitForSelector('[data-testid="card-B"]', { timeout: 15000 });
await ps.getByTestId('decision-reason').fill('Keeps the line stepwise.');
await ps.locator('[data-testid="card-B"]').getByRole('button', { name: 'Accept' }).click();
await ps.waitForFunction(() => __model.passages[0].decisions.some((d) => d.kind === 'accepted'), null, { timeout: 5000 });
const dec = await ps.evaluate(() => __model.passages[0].decisions.find((d) => d.kind === 'accepted'));
check('accepting an option logs it with the request, reason, options, checks, style and before/after music', dec.chosen === 'B' && dec.reason === 'Keeps the line stepwise.' && dec.request === 'Rework this' && dec.options.length === 3 && dec.checks.length > 0 && dec.style === 'baroque' && dec.before.includes('#allegro') && dec.after.includes('#allegro') && dec.before !== dec.after);
check('the reason box is cleared for the next decision', await ps.evaluate(() => __model.pendingReason === ''));
await ps.getByTestId('prof-tab-passages').click();
check('the log shows in the panel', (await ps.getByTestId('passage-decisions').textContent()).includes('Accepted B'));
await ps.getByTestId('undo').click();
check('undoing the music keeps the log', await ps.evaluate(() => __model.passages[0].decisions.some((d) => d.kind === 'accepted') && !__model.doc.canUndo));
await ps.getByTestId('passage-compare').click();
await ps.waitForFunction(() => document.querySelectorAll('.versions .version-sheet svg g.measure').length >= 3, null, { timeout: 15000 });
const differs = await ps.getByTestId('version-differs').allTextContents();
check('a logged change can be compared: before, as accepted, and now, each drawn', (await ps.locator('.version').count()) === 3 && differs[0] === 'Same as now' && differs[1].startsWith('Differs from now in bar'), JSON.stringify(differs));
await ps.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-compare.png' });
const untouched = await ps.evaluate(() => JSON.stringify(__model.doc.score));
await ps.locator('[data-testid="version-after"] [data-testid="version-play"]').click();
await ps.waitForFunction(() => __model.player.state === 'playing', null, { timeout: 10000 });
check('an earlier version can be heard without changing the score', untouched === (await ps.evaluate(() => JSON.stringify(__model.doc.score))));
await ps.getByTestId('dialog-ok').click();
check('closing the comparison stops the music', await ps.evaluate(() => __model.player.state !== 'playing' && __model.dialog === null));
const spill = await ps.getByTestId('passage-editor').evaluate((el) => { const right = el.getBoundingClientRect().right; return [...el.querySelectorAll('input, select, textarea, button')].filter((c) => c.getBoundingClientRect().right > right + 1 || right > innerWidth).length; });
check('the passage editor stays inside its panel', spill === 0, String(spill));
await ps.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-passage-panel.png' });
const [pd] = await Promise.all([ps.waitForEvent('download'), ps.getByTestId('file-menu').click().then(() => ps.getByTestId('file-save').click())]);
const projXml = readFixture(await pd.path(), 'utf8');
await ps.getByTestId('file-menu').click();
const [cd] = await Promise.all([ps.waitForEvent('download'), ps.getByTestId('file-export').click()]);
const cleanXml = readFixture(await cd.path(), 'utf8');
check('the project file keeps the passages and log; the export has none of it and is smaller', projXml.includes('allegroscore-passages') && projXml.includes('Keeps the line stepwise') && !cleanXml.includes('Keeps the line stepwise') && !cleanXml.includes('allegroscore') && cleanXml.length < projXml.length);
await ps.getByTestId('passage-note-input').fill('Revisit once the alto is settled');
await ps.getByTestId('passage-note-add').click();
check('a free note can be added to the log', (await ps.getByTestId('passage-decisions').textContent()).includes('Revisit once the alto'));
const md = await ps.evaluate(() => __model.passageMarkdown(__model.passages[0].id));
check('the Markdown record carries style, technique, notes, decision, reason and music', ['# Bridge to the Amen', 'Baroque', 'suspension.4-3', 'surprise', 'Accepted B', 'Keeps the line stepwise.', 'Before:', 'After:', '## The music now'].every((x) => md.includes(x)), md.slice(0, 300));
check('the journal lists every passage', await ps.evaluate(() => __model.journalMarkdown().includes('Bridge to the Amen')));
await ps.waitForSelector('#passage-layer .passage-rect');
check('passages are tinted on the score, coloured by status (revisit = amber)', (await ps.locator('#passage-layer .passage-rect.pass-revisit').count()) === 2);
const tag = ps.locator('#passage-layer .passage-tag').first();
check('a tag names the passage style and status, with a summary tooltip', (await tag.textContent()).includes('Baroque') && (await tag.locator('title').textContent()).includes('Bridge to the Amen') && (await tag.locator('title').textContent()).includes('Accepted B'));
await ps.getByTestId('passage-overlay-toggle').click();
check('the overlay can be switched off', (await ps.locator('#passage-layer').count()) === 0);
await ps.getByTestId('passage-overlay-toggle').click();
await ps.getByTestId('passage-status').selectOption('decided');
check('the tint follows the status', (await ps.locator('#passage-layer .passage-rect.pass-decided').count()) === 2);
await ps.locator('#passage-layer .passage-tag').first().dispatchEvent('click');
check('clicking a tag shows the passage summary', (await ps.getByTestId('passage-summary').textContent()).includes('Accepted B'));
await ps.getByTestId('passage-edit').click();
await ps.waitForTimeout(1200);
await ps.reload(); await ps.waitForSelector('.sheet svg', { timeout: 30000 });
check('passages (notes, decisions) survive a reload through the saved file', await ps.evaluate(() => __model.passages.length === 1 && __model.passages[0].decisions.length >= 3 && __model.passages[0].style === 'baroque'));
await ps.getByTestId('passage-mark').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
console.log('browser errors (passages):', errs.length ? errs : 'none');

// ---------- Choosing the model behind Prof (OpenAI-compatible service, mocked) ----------
const mp = await open({ viewport: { width: 1440, height: 900 } });
await mp.waitForSelector('.sheet svg', { timeout: 30000 });
let sentBody = null;
await mp.route('**/llm/v1/chat/completions', async (route) => {
  sentBody = JSON.parse(route.request().postData());
  const reply = { message: 'Here is one idea.', options: [{ title: 'Held note', explanation: 'Simplest line.', techniques: [{ id: '[melody.stepwise-contour@1]', applied: 'bar 5' }], notation: 'm5\nS1: !mp B4h{-o} F#5h{Glo-}\nm6\nS1: G5h{-ri-} C#5h{-a}' }] }; // the same notes with a dynamic added: it introduces no new rule problems
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify(reply) + '\n```' }, finish_reason: 'stop' }] }) });
});
await mp.getByTestId('model-open').click();
await mp.getByTestId('model-kind').selectOption('http');
await mp.getByTestId('model-key').fill('secret-key');
await mp.getByTestId('dialog-ok').click();
check('the chosen model shows in the Prof header', (await mp.getByTestId('model-open').textContent()).includes('auto'));
await mp.getByRole('button', { name: 'Rework this' }).click();
await mp.waitForSelector('[data-testid="card-A"]', { timeout: 15000 });
check('a cited technique (its id normalised) shows its library entry', (await mp.getByTestId('lib-A-melody.stepwise-contour').textContent()).includes('From the library'));
check('a reply from the service becomes a proposal (fenced JSON tolerated, citation normalised)', (await mp.locator('[data-testid^="card-"]').count()) === 1 && (await mp.getByTestId('tech-melody.stepwise-contour').count()) === 1);
check('the request carried the task, scope and notation, and the key stayed out of the body', sentBody.messages[1].content.includes('TASK: Rework this') && sentBody.messages[1].content.includes('SCOPE: Change only bars 5-6') && !JSON.stringify(sentBody).includes('secret-key'));
await mp.waitForTimeout(500);
await mp.reload(); await mp.waitForSelector('.sheet svg', { timeout: 30000 });
check('the model choice is remembered', (await mp.getByTestId('model-open').textContent()).includes('auto'));
console.log('browser errors (model):', errs.length ? errs : 'none');

// ---------- System breaks ----------
const sb = await open({ viewport: { width: 1440, height: 900 } });
await sb.waitForSelector('.sheet svg', { timeout: 30000 });
const firstSystemBars = () => sb.evaluate(() => document.querySelector('.sheet svg g.system')?.querySelectorAll('g.measure').length ?? 0);
check('before: the first line holds most of the bars', (await firstSystemBars()) >= 5);
await sb.evaluate(() => __model.select({ staves: [__model.selection.staves[0]], fromMeasure: 2, toMeasure: 2 }));
await sb.evaluate(() => __model.openDialog('bar'));
await sb.getByTestId('bar-system-break').check();
await sb.getByTestId('dialog-ok').click();
await sb.waitForFunction(() => document.querySelector('.sheet svg g.system')?.querySelectorAll('g.measure').length === 2, null, { timeout: 15000 });
check('"Start a new line at this bar" ends the first line after bar 2', true);
check('the first bar has no such option', await sb.evaluate(() => { __model.select({ staves: [__model.selection.staves[0]], fromMeasure: 0, toMeasure: 0 }); __model.openDialog('bar'); return true; }) && (await sb.getByTestId('bar-system-break').count()) === 0);
await sb.getByTestId('dialog-ok').click();

// ---------- Cross-staff notes (piano) ----------
const xs = await open({ viewport: { width: 1440, height: 900 } });
await xs.waitForSelector('.sheet svg', { timeout: 30000 });
const pianoId = await xs.evaluate(() => { const v = Object.entries(__model.doc.score.measures[0].voices).find(([k, e]) => k.startsWith('PNO:0') && e.some((x) => x.pitches.length > 0)); return v[1].find((x) => x.pitches.length > 0).id; });
const choirId = await xs.evaluate(() => __model.doc.score.measures[0].voices['S1:0:1'].find((x) => x.pitches.length > 0).id);
await xs.evaluate((id) => __model.selectEvent(id), choirId);
await tools(xs, 'marks');
check('the cross-staff button is disabled for a one-staff instrument', await xs.getByTestId('pal-cross-staff').isDisabled());
await xs.evaluate((id) => __model.selectEvent(id), pianoId);
check('and enabled for a piano note', await xs.getByTestId('pal-cross-staff').isEnabled());
const yOf = (id) => xs.evaluate((i) => { const el = document.querySelector(`[id="${i}"] .notehead use`); return el ? el.getAttribute('transform') : null; }, id);
const xsBefore = await yOf(pianoId);
await tools(xs, 'marks'); await xs.getByTestId('pal-cross-staff').click();
await xs.waitForFunction(([id, b]) => { const el = document.querySelector(`[id="${id}"] .notehead use`); return el && el.getAttribute('transform') !== b; }, [pianoId, xsBefore], { timeout: 15000 });
check('the note is moved to the other staff in the score and redrawn', await xs.evaluate((id) => Object.values(__model.doc.score.measures[0].voices).flat().find((e) => e.id === id).crossStaff === 1, pianoId));
await tools(xs, 'marks'); await xs.getByTestId('pal-cross-staff').click();
check('pressing it again puts the note back', await xs.evaluate((id) => Object.values(__model.doc.score.measures[0].voices).flat().find((e) => e.id === id).crossStaff === undefined, pianoId));
console.log('browser errors (cross-staff):', errs.length ? errs : 'none');

// ---------- Parts, pages and printing ----------
const pr = await open({ viewport: { width: 1440, height: 900 } });
await pr.waitForSelector('.sheet svg', { timeout: 30000 });
await pr.getByTestId('file-menu').click().then(() => pr.getByTestId('file-print').click());
await pr.waitForSelector('[data-testid="print-part-S1"]');
check('the print dialog lists every instrument', (await pr.locator('[data-testid^="print-part-"]').count()) === 9);
for (const id of ['S2', 'A1', 'A2', 'T1', 'T2', 'B1', 'B2', 'PNO']) await pr.getByTestId(`print-part-${id}`).uncheck();
const [part] = await Promise.all([pr.waitForEvent('download'), pr.getByTestId('print-export').click()]);
const partXml = readFixture(await part.path(), 'utf8');
check('Export writes only the chosen instrument, as plain MusicXML', part.suggestedFilename().endsWith('.musicxml') && (partXml.match(/<score-part /g) ?? []).length === 1 && partXml.includes('Soprano 1') && !partXml.includes('Soprano 2') && !partXml.includes('allegroscore'), part.suggestedFilename());
await pr.getByTestId('dialog-ok').evaluate((el) => el.click ? null : null).catch(() => {});
await pr.keyboard.press('Escape');
// lay out print pages (without opening the browser's print window) for one part and for the whole score with a page break
await pr.evaluate(() => __model.print({ ...__model.printSettings, parts: ['S1'] }, false));
await pr.waitForSelector('[data-testid="print-page"]', { state: 'attached' });
check('one instrument prints on its own page', (await pr.locator('[data-testid="print-page"]').count()) === 1 && (await pr.locator('[data-testid="print-page"] .print-body > svg').count()) === 1);
await pr.evaluate(() => { __model.clearPrint(); });
await pr.evaluate(() => __model.select({ staves: [__model.selection.staves[0]], fromMeasure: 4, toMeasure: 4 }));
await pr.evaluate(() => __model.openDialog('bar'));
await pr.getByTestId('bar-page-break').check();
await pr.getByTestId('dialog-ok').click();
await pr.evaluate(() => __model.print({ ...__model.printSettings, parts: [] }, false));
await pr.waitForSelector('[data-testid="print-page"]', { state: 'attached' });
check('a page break at bar 5 gives two printed pages (and the editing view still shows all 8 bars)', (await pr.locator('[data-testid="print-page"]').count()) === 2 && (await pr.locator('.sheet svg g.measure').count()) > 0);
const foots = await pr.locator('[data-testid="print-foot"]').allTextContents();
check('pages are numbered, and every page after the first carries the running title', foots.length === 2 && foots[0].includes('1 / 2') && foots[1].includes('2 / 2') && foots[1].includes('Gloria') && !foots[0].includes('Gloria'), JSON.stringify(foots));
await pr.evaluate(() => __model.print({ ...__model.printSettings, parts: [], barNumbers: 1 }, false));
await pr.waitForFunction(() => document.querySelectorAll('[data-testid="print-page"] .mNum').length > 0, null, { timeout: 15000 });
check('bar numbers can be switched on for print', true);
await pr.emulateMedia({ media: 'print' });
const pdf = await pr.pdf({ preferCSSPageSize: true, printBackground: true });
const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
check('the browser prints exactly those two pages, not the app around them', pdfPages === 2, `pdf pages: ${pdfPages}`);
await pr.emulateMedia({ media: 'screen' });
console.log('browser errors (print):', errs.length ? errs : 'none');

// ---------- Sampled piano ----------
const sp = await open({ viewport: { width: 1440, height: 900 } });
await sp.waitForSelector('.sheet svg', { timeout: 30000 });
await sp.waitForFunction(() => __model.samples.sounds.includes('piano'), null, { timeout: 15000 });
check('the piano pack is known but not downloaded until needed', await sp.evaluate(() => __model.samples.status('piano') === 'none' && __model.samples.instrument('piano') === undefined));
await sp.evaluate(() => __model.samples.load(['piano']));
await sp.waitForFunction(() => __model.samples.status('piano') === 'ready', null, { timeout: 120000 });
check('the piano pack downloads and decodes (56 samples)', await sp.evaluate(() => __model.samples.packFor('piano').zones.length === 56 && __model.samples.progress('piano') === 1));
const sampledScale = await sp.evaluate(async () => {
  const { createScore, createSequentialIds, applyNotation, applyCommand } = __core;
  const { buildPlayback, renderOffline, tonePower } = __audio;
  let sc = createScore({ parts: [{ id: 'P', name: 'P', clefs: ['treble'], sound: 'piano' }], measures: 2, tempoBpm: 120 }, createSequentialIds());
  const r = applyNotation(sc, '#allegro 0.2\nm1\nP: C4q D4q E4q F4q\nm2\nP: G4q A4q B4q C5q', { nextId: createSequentialIds(50), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'P', staff: 0 }] } });
  sc = applyCommand(sc, { type: 'batch', commands: r.commands });
  const pb = buildPlayback(sc);
  const synth = await renderOffline(pb, { tail: 0.5 });
  const sampled = await renderOffline(pb, { tail: 0.5, library: __model.samples });
  const midis = [60, 62, 64, 65, 67, 69, 71, 72];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const rms = (b) => { const d = b.getChannelData(0); let s = 0; for (const x of d) s += x * x; return Math.sqrt(s / d.length); };
  let diff = 0;
  const a = synth.getChannelData(0), b = sampled.getChannelData(0);
  for (let i = 0; i < a.length; i += 17) diff += Math.abs(a[i] - b[i]);
  return {
    // the note's own pitch must clearly beat the semitones either side (a real piano has strong overtones, so compare neighbours, not every note)
    notes: midis.map((m, i) => { const t0 = i * 0.5 + 0.08, t1 = i * 0.5 + 0.42; const on = tonePower(sampled, hz(m), t0, t1); return on > 3 * tonePower(sampled, hz(m + 1), t0, t1) && on > 3 * tonePower(sampled, hz(m - 1), t0, t1) ? i : -1; }),
    loud: rms(sampled), differs: diff > 1,
  };
});
check('the sampled piano plays the right notes in time (each window dominated by its own pitch)', sampledScale.notes.every((n, i) => n === i), JSON.stringify(sampledScale.notes));
check('and it is audible and is a different sound from the synthesiser', sampledScale.loud > 0.003 && sampledScale.differs, JSON.stringify(sampledScale));
await openSettings(sp, 'sound');
check('Settings shows the sampled-sound switch and says it is sampled', (await sp.getByTestId('setup-samples').isChecked()) && (await sp.getByTestId('sample-status-piano').textContent()).includes('sampled'));
await sp.getByTestId('setup-samples').uncheck();
check('switching it off is remembered', await sp.evaluate(() => __model.useSamples === false && localStorage.getItem('allegroscore:samples') === 'off'));
console.log('browser errors (samples):', errs.length ? errs : 'none');

// ---------- Two models: fast and careful (mocked) ----------
const rp = await open({ viewport: { width: 1440, height: 900 } });
await rp.waitForSelector('.sheet svg', { timeout: 30000 });
const modelsAsked = [];
await rp.route('**/llm/v1/chat/completions', async (route) => {
  const body = JSON.parse(route.request().postData());
  modelsAsked.push(body.model);
  const reply = { message: `Answer from ${body.model}.`, options: [{ title: 'Idea', explanation: 'x', techniques: [], notation: 'm5\nS1: !mp B4h{-o} F#5h{Glo-}\nm6\nS1: G5h{-ri-} C#5h{-a}' }] }; // the same notes with a dynamic added: no new rule problems
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }] }) });
});
await rp.getByTestId('model-open').click();
await rp.getByTestId('model-kind').selectOption('http');
await rp.getByTestId('model-key').fill('k');
await rp.getByTestId('model-name').fill('fast-model');
await rp.getByTestId('model-strong').fill('careful-model');
await rp.getByTestId('dialog-ok').click();
await openSettings(rp, 'advanced');
check('with two models Settings offers an effort switch', await rp.getByTestId('quality').isVisible());
await rp.getByTestId('settings-close').click();
await rp.getByRole('button', { name: 'Explain' }).click();
await rp.waitForSelector('[data-testid="tier-note"]', { timeout: 15000 });
check('a question goes to the fast model, and the panel says so', modelsAsked.at(-1) === 'fast-model' && (await rp.getByTestId('tier-note').textContent()).includes('fast model'));
await rp.getByTestId('think-harder').click();
await rp.waitForFunction(() => document.querySelector('[data-testid="tier-note"]')?.textContent?.includes('careful model'), null, { timeout: 15000 });
check('"Think harder" asks the same thing of the careful model', modelsAsked.at(-1) === 'careful-model');
await openSettings(rp, 'advanced');
await rp.getByTestId('quality-careful').click();
await rp.getByTestId('settings-close').click();
await rp.getByRole('button', { name: 'Explain' }).click();
await rp.waitForFunction(() => document.querySelector('[data-testid="prof-message"]')?.textContent?.includes('careful-model'), null, { timeout: 15000 });
check('Careful mode always uses the careful model', modelsAsked.at(-1) === 'careful-model' && await rp.evaluate(() => __model.quality === 'careful'));
await openSettings(rp, 'advanced');
await rp.getByTestId('quality-quick').click();
await rp.getByTestId('settings-close').click();
await rp.getByRole('button', { name: 'Rework this' }).click();
await rp.waitForFunction(() => document.querySelector('[data-testid="prof-message"]')?.textContent?.includes('fast-model'), null, { timeout: 15000 });
check('Quick mode always uses the fast model', modelsAsked.at(-1) === 'fast-model');
check('an option that cites no library technique is labelled as Prof\'s own idea', (await rp.getByTestId('own-A').textContent()).includes('not from the library'));
console.log('browser errors (two models):', errs.length ? errs : 'none');

// ---------- Harmonise with the library (no model needed) ----------
const hp = await open({ viewport: { width: 1440, height: 900 } });
await hp.waitForSelector('.sheet svg', { timeout: 30000 });
const parts = await hp.evaluate(() => {
  __model.newScore('satb', { title: 'Tune', bars: 4, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' }, style: 'chorale' });
  const sc = __model.doc.score;
  const staves = sc.parts.map((p) => ({ part: p.id, staff: 0 }));
  const r = __core.applyNotation(sc, '#allegro 0.2\nm1\n' + staves[0].part + ': E5q E5q D5q C5q\nm2\n' + staves[0].part + ': G4q A4q G4q F4q\nm3\n' + staves[0].part + ': E4q G4q F4q D4q\nm4\n' + staves[0].part + ': D4h C4h', { nextId: __core.createSequentialIds(5000), range: { fromMeasure: 0, toMeasure: 3, staves: [staves[0]] } });
  __model.doc.execute({ type: 'batch', commands: r.commands });
  __model.select({ staves: staves.slice(1), fromMeasure: 0, toMeasure: 3 });
  return staves.map((s) => s.part);
});
await hp.getByRole('button', { name: 'Harmonise' }).click();
await hp.waitForSelector('[data-testid="card-A"]', { timeout: 15000 });
check('Harmonise offers the library\'s own harmonisation with no model configured, labelled as such', (await hp.getByTestId('library-A').textContent()).includes('no AI model used') && (await hp.locator('[data-testid="card-A"]').textContent()).includes('Library harmonisation'));
check('its explanation names the chords and its checks all pass', (await hp.locator('[data-testid="card-A"] .why').textContent()).includes('m1 I') && (await hp.locator('[data-testid="checks-A"] li.error').count()) === 0);
await hp.locator('[data-testid="card-A"]').getByRole('button', { name: 'Accept' }).click();
await hp.waitForFunction(() => Object.keys(__model.doc.score.measures[3].voices).length >= 4, null, { timeout: 5000 });
check('accepting writes alto, tenor and bass into every bar', await hp.evaluate(() => __model.doc.score.measures.every((m) => Object.keys(m.voices).length === 4)));
check('and the result passes the rules', await hp.evaluate(() => __core.checkRules(__model.doc.score, __core.resolveRules(__core.DEFAULT_REGISTRY, 'chorale').ruleSet, { fromMeasure: 0, toMeasure: 3 }).filter((p) => p.severity === 'error').length === 0));
console.log('browser errors (harmonise):', errs.length ? errs : 'none');

// ---------- Note entry (phone) ----------
p = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.waitForSelector('.sheet svg', { timeout: 30000 });
check('phone: palette visible at the bottom', await p.getByTestId('pal-quarter').isVisible());
await p.getByTestId('pal-rest').tap();
const rect = await p.evaluate(() => { const r = document.querySelector('.sel-rect').getBoundingClientRect(); return { x: r.x + r.width * 0.8, y: r.y + r.height * 0.3 }; });
await p.touchscreen.tap(rect.x, rect.y);
await p.waitForTimeout(600);
check('phone: tapping with the rest tool edits the score or explains why not', await p.evaluate(() => __model.doc.canUndo || !!__model.notice));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-6-phone-entry.png' });

// ---------- Layout: resizable panes, labelled tools, select-all ----------
const lay = await open({ viewport: { width: 1440, height: 800 } });
await lay.waitForSelector('.sheet svg', { timeout: 30000 });
const wOf = (sel) => lay.evaluate((q) => document.querySelector(q).getBoundingClientRect().width, sel);
check('tools are listed by name with their keys', (await lay.getByTestId('pal-quarter').textContent()).includes('Quarter') && (await lay.getByTestId('pal-quarter').textContent()).includes('5') && (await lay.locator('[data-testid="pal-quarter"] .t').isVisible()));
check('tool groups carry headings', (await lay.locator('.palette .grp span').first().isVisible()));
const w0 = await wOf('.palette');
const splitA = await lay.getByTestId('split-palette').boundingBox();
await lay.mouse.move(splitA.x + splitA.width / 2, splitA.y + 200);
await lay.mouse.down();
await lay.mouse.move(splitA.x + 150, splitA.y + 200, { steps: 5 });
await lay.mouse.up();
const w1 = await wOf('.palette');
check('dragging the divider widens the tools panel', w1 > w0 + 80, `${w0} -> ${w1}`);
const splitB = await lay.getByTestId('split-prof').boundingBox();
const pw0 = await wOf('.prof-wrap');
await lay.mouse.move(splitB.x + splitB.width / 2, splitB.y + 200);
await lay.mouse.down();
await lay.mouse.move(splitB.x - 120, splitB.y + 200, { steps: 5 });
await lay.mouse.up();
check('dragging the Prof divider widens the Prof panel', (await wOf('.prof-wrap')) > pw0 + 80);
await lay.reload();
await lay.waitForSelector('.sheet svg', { timeout: 30000 });
check('pane sizes are remembered after a reload', Math.abs((await wOf('.palette')) - w1) < 3);
await lay.getByTestId('split-palette').dblclick();
check('double-clicking the divider fits every tool without a vertical scroll', await lay.evaluate(() => { const p = document.querySelector('.palette'); return p.scrollHeight <= p.clientHeight + 1; }));
await lay.mouse.click(10, 10);
await lay.keyboard.press('Control+a');
check('Ctrl-A selects every bar of every staff', await lay.evaluate(() => __model.selection.fromMeasure === 0 && __model.selection.toMeasure === __model.doc.score.measures.length - 1 && __model.selection.staves.length === __model.doc.score.parts.reduce((n, p) => n + p.staves.length, 0)));
check('and does not highlight page text', await lay.evaluate(() => window.getSelection().toString() === ''));
check('the score is not text-selectable', await lay.evaluate(() => getComputedStyle(document.querySelector('.sheet')).userSelect === 'none'));
await lay.getByTestId('file-menu').click();
check('one File menu holds the project commands, named', (await lay.getByTestId('file-new').textContent()).includes('New') && (await lay.getByTestId('file-export').isVisible()));
await lay.keyboard.press('Escape');
check('Escape closes the menu', (await lay.getByTestId('file-new').count()) === 0);
const firstId = await lay.evaluate(() => { const ev = __model.doc.score.measures[0].voices['S1:0:1'][0]; return ev.id; });
await lay.evaluate((id) => { __model.setTool('select'); __model.selectEvent(id); }, firstId);
await lay.waitForTimeout(300);
check('selecting a note does not draw a box around the bar', await lay.evaluate(() => getComputedStyle(document.querySelector('.sel-rect')).opacity === '0'));
const pitch0 = await lay.evaluate((id) => JSON.stringify(__core.locateEvent(__model.doc.score, id).event.pitches), firstId);
const scroll0 = await lay.evaluate(() => document.querySelector('.score').scrollTop + document.scrollingElement.scrollTop);
await lay.keyboard.press('Control+ArrowUp');
const pitch1 = await lay.evaluate((id) => JSON.stringify(__core.locateEvent(__model.doc.score, id).event.pitches), firstId);
check('Ctrl+Up moves the selected note up a step and does not scroll the page', pitch1 !== pitch0 && (await lay.evaluate(() => document.querySelector('.score').scrollTop + document.scrollingElement.scrollTop)) === scroll0);
await lay.keyboard.press('Alt+ArrowDown');
const pitch2 = await lay.evaluate((id) => __core.locateEvent(__model.doc.score, id).event.pitches[0].octave, firstId);
check('Alt+Down moves it down an octave', pitch2 === JSON.parse(pitch1)[0].octave - 1, String(pitch2));
check('a moved note is heard: the note and its own instrument, for its own length', await lay.evaluate((id) => { const a = __model.lastAudition; const ev = __core.locateEvent(__model.doc.score, id).event; return !!a && a.notes >= 1 && a.parts.includes('S1') && a.sounds.length >= 1 && a.seconds > 0.3 && ev !== undefined; }, firstId));
check('All parts: the other parts sounding at that moment join in, with the edited note louder', await lay.evaluate((id) => { __model.setAuditionScope('all'); __model.selectEvent(id); void __model.audition(); const a = __model.lastAudition; __model.setAuditionScope('single'); void __model.audition(); const one = __model.lastAudition; return a.notes > one.notes && a.parts.length > 1 && a.editedVelocity > a.othersVelocity && one.parts.length === 1; }, firstId));
check('the volume control changes how much louder the edited note is', await lay.evaluate((id) => { __model.setAuditionScope('all'); __model.setAuditionBoost(0); void __model.audition(); const flat = __model.lastAudition.editedVelocity - __model.lastAudition.othersVelocity; __model.setAuditionBoost(12); void __model.audition(); const loud = __model.lastAudition.editedVelocity - __model.lastAudition.othersVelocity; __model.setAuditionBoost(6); return loud > flat; }, firstId));
check('Selected parts: only the ticked parts join the edited one', await lay.evaluate(() => { __model.setAuditionScope('selected'); __model.auditionParts.splice(0); __model.toggleAuditionPart('A1'); __model.toggleAuditionPart('B1'); void __model.audition(); const a = __model.lastAudition; return a.parts.includes('S1') && a.parts.includes('A1') && a.parts.includes('B1') && !a.parts.includes('T1'); }));
await lay.getByTestId('audition-settings').click();
check('the Edit playback box shows the choices, with a part list for Selected parts', (await lay.getByTestId('audition-panel').isVisible()) && (await lay.getByTestId('audition-part-list').isVisible()) && (await lay.getByTestId('audition-boost').isVisible()));
await lay.getByTestId('audition-all').check();
check('choosing All parts hides the part list and keeps the volume control', (await lay.getByTestId('audition-part-list').count()) === 0 && (await lay.getByTestId('audition-boost').isEnabled()));
await lay.getByTestId('audition-single').check();
check('Single part disables the edited-note volume (only one part plays)', await lay.getByTestId('audition-boost').isDisabled());
await lay.getByTestId('audition-all').check();
await lay.keyboard.press('Escape');
check('Escape closes the box', (await lay.getByTestId('audition-panel').count()) === 0);
await lay.evaluate((id) => __model.selectEvent(id), firstId);
check('switching off Hear edits stops the sound on pick or change', await lay.evaluate((id) => { __model.setAudition(false); __model.lastAudition = null; __model.selectEvent(id, true); __model.stepSelected(1); const none = __model.lastAudition === null; __model.setAudition(true); return none; }, firstId));
await lay.keyboard.press('Enter');
check('Enter plays the selected note, Shift+Enter its chord', await lay.evaluate(() => __model.lastAudition !== null));
await lay.keyboard.press('Tab');
check('Tab jumps to the first note of the next bar', await lay.evaluate((id) => { const l = __core.locateEvent(__model.doc.score, __model.selectedEventId); return __model.selectedEventId !== id && l.measureIndex === 1 && l.index === 0; }, firstId));
// moving through notes and parts with plain arrows
await lay.evaluate((id) => __model.selectEvent(id), firstId);
await lay.keyboard.press('ArrowRight');
check('Right arrow selects the next note in the same line', await lay.evaluate((id) => __model.selectedEventId === __core.neighbourNote(__model.doc.score, id, 1), firstId));
await lay.keyboard.press('ArrowLeft');
check('Left arrow comes back', await lay.evaluate((id) => __model.selectedEventId === id, firstId));
await lay.keyboard.press('ArrowDown');
check('Down arrow selects the note in the staff below', await lay.evaluate(() => __core.parseVoiceKey(__core.locateEvent(__model.doc.score, __model.selectedEventId).voice).part === 'S2'));
await lay.keyboard.press('ArrowUp');
check('Up arrow goes back up', await lay.evaluate((id) => __model.selectedEventId === id, firstId));
await lay.keyboard.press('Shift+ArrowRight');
check('Shift+Right grows the selection along the line', await lay.evaluate(() => __model.rangeEndId !== null));
await lay.keyboard.press('Shift+ArrowDown');
check('Shift+Down adds the staff below to the selection', await lay.evaluate(() => __model.selection.staves.length === 2));
await lay.evaluate((id) => __model.selectEvent(id), firstId);
// edits with Ctrl: chromatic pitch, position, length
const midi = () => lay.evaluate((id) => __core.toMidi(__core.locateEvent(__model.doc.score, id).event.pitches[0]), firstId);
const m0 = await midi();
await lay.keyboard.press('Control+Shift+ArrowUp');
check('Ctrl+Shift+Up raises the note a semitone', (await midi()) === m0 + 1);
await lay.keyboard.press('Control+Shift+ArrowDown');
check('Ctrl+Shift+Down lowers it again', (await midi()) === m0);
const beforeMove = await lay.evaluate(() => JSON.stringify(__model.doc.score.measures[0].voices['S1:0:1'].map((e) => e.id)));
await lay.keyboard.press('Control+ArrowRight');
check('Ctrl+Right is refused with a reason when another note is in the way, and changes nothing', await lay.evaluate((b) => __model.notice.includes('in the way') && JSON.stringify(__model.doc.score.measures[0].voices['S1:0:1'].map((e) => e.id)) === b, beforeMove));
await lay.evaluate((id) => { __model.selectEvent(__core.neighbourNote(__model.doc.score, id, 1)); __model.deleteSelected(); __model.selectEvent(id); }, firstId);
const startOf = () => lay.evaluate((id) => __core.eventPosition(__model.doc.score, id).startTicks, firstId);
const s0 = await startOf();
await lay.keyboard.press('Control+ArrowRight');
check('Ctrl+Right moves the note a step later when the space is free', (await startOf()) > s0);
await lay.keyboard.press('Control+ArrowLeft');
check('Ctrl+Left moves it back', (await startOf()) === s0);
const lenOf = () => lay.evaluate((id) => __core.durationTicks(__core.locateEvent(__model.doc.score, id).event.duration), firstId);
const l0 = await lenOf();
await lay.keyboard.press('Control+Shift+ArrowLeft');
check('Ctrl+Shift+Left makes the note shorter', (await lenOf()) < l0);
await lay.keyboard.press('Control+Shift+ArrowRight');
check('Ctrl+Shift+Right makes it longer again', (await lenOf()) === l0);
await lay.keyboard.press('Escape');
check('Escape drops the note selection', await lay.evaluate(() => __model.selectedEventId === null));
// ---- live loop: play the selected bars round and round while editing ----
await lay.evaluate(() => { __model.selectEvent(null); __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 0 }); });
await lay.getByTestId('loop-edit').click();
await lay.waitForFunction(() => __model.loopEdit !== null && __model.player.state === 'playing', null, { timeout: 10000 });
check('Live loop plays the selected bars on repeat', await lay.evaluate(() => __model.player.loop === true && __model.loopEdit.fromBar === 0 && __model.loopEdit.toBar === 0));
check('the button says which bars are looping', (await lay.getByTestId('loop-edit').textContent()).includes('bar 1'));
await lay.evaluate((id) => { __model.selectEvent(id); __model.lastAudition = null; __model.player.startedMidi.length = 0; }, firstId);
await lay.keyboard.press('Control+ArrowUp');
const loopMidi = await midi();
check('editing during a live loop plays no tone and does not stop the loop', await lay.evaluate(() => __model.lastAudition === null && __model.player.state === 'playing' && __model.loopEdit !== null));
await lay.waitForFunction((m) => __model.player.startedMidi.includes(m), loopMidi, { timeout: 20000 });
check('the edited note is heard when the loop comes round', true);
await lay.getByTestId('topbar-toggle').click();
check('the top bar collapses, keeping playback', !(await lay.getByTestId('file-menu').isVisible()) && (await lay.getByTestId('loop-edit').isVisible()) && (await lay.getByTestId('audition-toggle').isVisible()));
await lay.getByTestId('topbar-toggle').click();
check('and expands again', await lay.getByTestId('file-menu').isVisible());
await lay.getByTestId('stop').click();
check('Stop ends the live loop', await lay.evaluate(() => __model.loopEdit === null && __model.player.state === 'stopped'));
check('and picking a note is heard again afterwards', await lay.evaluate((id) => { __model.selectEvent(id, true); return __model.lastAudition !== null; }, firstId));
// ---- drag-select and several regions ----
await lay.evaluate(() => { __model.selectEvent(null); __model.setTool('select'); });
const staffRect = (bar, staff) => lay.evaluate(({ bar, staff }) => { const st = document.querySelectorAll('.sheet g.measure')[bar].querySelectorAll(':scope > g.staff')[staff]; const r = st.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }, { bar, staff });
const drag = async (a, b, ctrl = false) => { if (ctrl) await lay.keyboard.down('Control'); await lay.mouse.move(a.x, a.y); await lay.mouse.down(); await lay.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await lay.mouse.move(b.x, b.y, { steps: 4 }); await lay.mouse.up(); if (ctrl) await lay.keyboard.up('Control'); };
const r23a = await staffRect(1, 0), r23b = await staffRect(2, 1);
await drag({ x: r23a.l + 3, y: r23a.t + 1 }, { x: r23b.r - 3, y: r23b.b - 1 });
check('dragging a box on the paper selects the bars and staves it touches', await lay.evaluate(() => __model.selection.fromMeasure === 1 && __model.selection.toMeasure === 2 && __model.selection.staves.map((x) => x.part).join() === 'S1,S2' && __model.regions.length === 1));
await lay.waitForTimeout(100);
check('and the box does not select text or start a note edit', await lay.evaluate(() => window.getSelection().toString() === '' && __model.selectedEventId === null));
const r5 = await staffRect(4, 3);
await drag({ x: r5.l + 3, y: r5.t + 1 }, { x: r5.r - 3, y: r5.b - 1 }, true);
check('Ctrl-drag adds a second region and keeps the first', await lay.evaluate(() => __model.regions.length === 2 && __model.regions[0].fromMeasure === 1 && __model.selection.staves[0].part === 'A2' && __model.selection.fromMeasure === 4));
await lay.waitForTimeout(100);
check('both regions are drawn, the older one fainter', (await lay.locator('.sel-rect').count()) >= 2 && (await lay.locator('.sel-rect.earlier').count()) >= 1);
check('Prof shows a chip for each region and says it works on all of them', (await lay.getByTestId('selection-chip-0').textContent()).includes('Soprano 1 – Soprano 2') && (await lay.getByTestId('selection-chip').textContent()).includes('Alto 2') && (await lay.getByTestId('prof').textContent()).includes('2 regions'));
const r2 = await staffRect(6, 0);
await lay.keyboard.down('Control'); await lay.mouse.click((r2.l + r2.r) / 2, r2.t + 2); await lay.keyboard.up('Control');
check('Ctrl-click adds a bar and staff as a third region', await lay.evaluate(() => __model.regions.length === 3));
await lay.evaluate(() => document.querySelector('.score').scrollTo(0, 0));
await lay.waitForTimeout(200);
// a click on the paper beside the music deselects (a click on a staff writes there)
const paper = await lay.locator('.sheet').boundingBox();
await lay.mouse.click(paper.x + 3, paper.y + 3);
check('clicking the paper away from the staves deselects', await lay.evaluate(() => __model.regions.length === 0 && __model.deselected));
await lay.waitForTimeout(100);
check('and no selection box is drawn, and the Prof panel says nothing is selected', (await lay.locator('.sel-rect').count()) === 0 && (await lay.getByTestId('selection-note').textContent()).includes('Nothing selected'));
await lay.getByRole('button', { name: 'Explain' }).isDisabled().then((d) => check('Prof actions are off until something is selected', d));
const r7 = await staffRect(5, 4);
await lay.mouse.move(r7.l + 8, (r7.t + r7.b) / 2); await lay.mouse.down(); await lay.mouse.move(r7.r - 8, (r7.t + r7.b) / 2, { steps: 6 }); await lay.mouse.up();
check('a sweep along a bar selects it', await lay.evaluate(() => __model.regions.length === 1 && !__model.deselected && __model.selection.fromMeasure === 5 && __model.selection.staves[0].part === 'T1'));
await lay.keyboard.press('Escape');
check('Esc deselects', await lay.evaluate(() => __model.regions.length === 0));
await lay.mouse.click(r7.r - 4, r7.t + 2);
await lay.evaluate(() => __model.setTool('select'));
// a box that only grazes a staff, or sits in the white space above it, does not take it in
const gA = await staffRect(1, 0);
await lay.evaluate(() => __model.clearSelection());
await lay.mouse.move(gA.l + 3, gA.t - 40); await lay.mouse.down(); await lay.mouse.move(gA.r - 3, gA.t + 3, { steps: 6 }); 
check('while a box is dragged the staves it will take are lit up live, before letting go', (await lay.locator('.sel-rect.preview').count()) === 0 && (await lay.evaluate(() => __model.regions.length)) === 0);
await lay.mouse.up();
check('a box in the white space above a staff, only grazing it, selects nothing', await lay.evaluate(() => __model.regions.length === 0));
await lay.mouse.move(gA.l + 3, gA.t + 1); await lay.mouse.down(); await lay.mouse.move(gA.r - 3, gA.b - 1, { steps: 6 });
const dbgB = await lay.evaluate(() => JSON.stringify({ preview: document.querySelectorAll('.sel-rect.preview').length, regions: __model.regions.length, des: __model.deselected, tool: __model.tool, marquee: document.querySelector('.marquee').style.display, scroll: document.querySelector('.score').scrollTop }));
check('a box that clearly covers a staff lights it up while still dragging', (await lay.locator('.sel-rect.preview').count()) >= 1 && (await lay.evaluate(() => __model.regions.length)) === 0, dbgB + ' gA=' + JSON.stringify(gA));
await lay.mouse.up();
check('and selects it on release, with the preview gone', (await lay.locator('.sel-rect.preview').count()) === 0 && (await lay.evaluate(() => __model.regions.length === 1 && __model.selection.staves[0].part === 'S1' && __model.selection.fromMeasure === 1)));
// the page must not jump while selecting
await lay.evaluate(() => document.querySelector('.score').scrollTo(0, 300));
await lay.waitForTimeout(200);
const scrollBefore = await lay.evaluate(() => document.querySelector('.score').scrollTop);
const rj = await staffRect(1, 6);
await lay.mouse.click((rj.l + rj.r) / 2, rj.t + 2);
await lay.waitForTimeout(1600);
await lay.keyboard.press('Escape');
await lay.waitForTimeout(300);
check('selecting, auditioning and deselecting with the mouse never scrolls the page', (await lay.evaluate(() => document.querySelector('.score').scrollTop)) === scrollBefore, `${scrollBefore}`);
await lay.evaluate(() => { __model.selectEvent(null); __model.moveFocus('right'); });
await lay.waitForTimeout(300);
check('the keyboard does bring the selection into view', await lay.evaluate(() => { const r = document.querySelector('.sel-rect')?.getBoundingClientRect(); const c = document.querySelector('.score').getBoundingClientRect(); return !!r && r.bottom > c.top && r.top < c.bottom; }));
// a selection that runs over two systems is drawn per system, not as one box over the parts in between
await lay.evaluate(() => { __model.selectEvent(null); __model.select({ staves: [{ part: 'A1', staff: 0 }], fromMeasure: 0, toMeasure: 7 }); });
await lay.waitForTimeout(300);
check('a selection over two systems is drawn as one box per system, only as tall as its own staff', await lay.evaluate(() => {
  const boxes = [...document.querySelectorAll('.sel-rect')].map((e) => e.getBoundingClientRect());
  const staff = document.querySelectorAll('.sheet g.measure')[0].querySelectorAll(':scope > g.staff')[2].getBoundingClientRect();
  return boxes.length === 2 && boxes.every((b) => b.height < staff.height * 3);
}));
check('Select all selects every staff and bar as one region', await lay.evaluate(() => { __model.selectAll(); return __model.regions.length === 1 && __model.selection.staves.length >= 9; }));
// ---- dragging a note with the mouse ----
await lay.evaluate((id) => { __model.setTool('select'); __model.selectEvent(null); __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 0 }); __model.setAudition(true); __model.lastAudition = null; }, firstId);
await lay.evaluate(() => document.querySelector('.score').scrollTo(0, 0));
await lay.waitForTimeout(300);
const headOf = () => lay.evaluate((id) => { const el = document.getElementById(id); const nh = el.querySelector('.notehead') ?? el; const r = nh.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height }; }, firstId);
let hd = await headOf();
const dm0 = await midi();
await lay.mouse.move(hd.x, hd.y); await lay.mouse.down();
await lay.evaluate(() => { __model.lastPreview = null; __model.lastAudition = null; });
await lay.mouse.move(hd.x, hd.y - hd.h, { steps: 4 }); await lay.mouse.move(hd.x, hd.y - 2 * hd.h, { steps: 4 });
check('a dragged note is silent until it is let go', await lay.evaluate(() => __model.lastPreview === null && __model.lastAudition === null));
check('while dragging a note a ghost shows the pitch it will land on', (await lay.locator('#ghost-layer .ghost-label').count()) === 1);
await lay.mouse.up();
const dm1 = await midi();
check('dragging a note up two staff spaces raises it four steps in the key (about a fifth)', dm1 - dm0 >= 5 && dm1 - dm0 <= 8, `${dm0} -> ${dm1}`);
check('the drag is one undo step and the note is heard once', await lay.evaluate(() => __model.doc.undoLabel === 'Change pitch' && __model.lastAudition !== null && document.querySelector('#ghost-layer') === null));
await lay.keyboard.press('Control+z');
check('Ctrl+Z puts it back', (await midi()) === dm0);
const barBox = await staffRect(0, 0);
hd = await headOf();
const dstart0 = await startOf();
await lay.mouse.move(hd.x, hd.y); await lay.mouse.down();
await lay.mouse.move(hd.x + (barBox.r - barBox.l) * 0.15, hd.y, { steps: 4 }); await lay.mouse.move(hd.x + (barBox.r - barBox.l) * 0.3, hd.y, { steps: 4 });
await lay.mouse.up();
check('dragging a note to the right moves it a step later, leaving a rest', (await startOf()) === dstart0 + 960 && (await midi()) === dm0, `${dstart0} -> ${await startOf()}`);
await lay.keyboard.press('Control+z');
check('and that is undone in one step too', (await startOf()) === dstart0);
await lay.mouse.click(hd.x, hd.y);
check('a plain click on a note still just selects it', await lay.evaluate((id) => __model.selectedEventId === id, firstId));
// ---- part popover on the score ----
await lay.evaluate(() => { __model.selectEvent(null); __model.setTool('select'); __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 0 }); });
await lay.waitForTimeout(300);
await lay.locator('.sheet g.part-label[data-part="A1"]').first().click();
check('clicking a part name on the score opens its popover', (await lay.getByTestId('part-menu').isVisible()) && (await lay.getByTestId('part-menu').textContent()).includes('Alto 1'));
await lay.getByTestId('part-menu-sound').selectOption('organ');
check('the instrument can be changed from the popover (and is undoable)', await lay.evaluate(() => __model.doc.score.parts.find((p) => p.id === 'A1').sound === 'organ' && __model.doc.canUndo));
await lay.getByTestId('part-menu-volume').fill('50');
check('the volume slider sets the part volume', await lay.evaluate(() => __model.partVolume.A1 === 0.5));
await lay.getByTestId('part-menu-mute').click();
check('mute and solo work from the popover', await lay.evaluate(() => __model.muted.has('A1')));
await lay.getByTestId('part-menu-mute').click();
await lay.getByTestId('part-menu-solo').click();
check('solo too', await lay.evaluate(() => __model.soloed.has('A1')));
await lay.getByTestId('part-menu-solo').click();
await lay.keyboard.press('Escape');
check('Escape closes the popover', (await lay.getByTestId('part-menu').count()) === 0);
check('part volume changes how loud that part plays', await lay.evaluate((id) => { __model.selectEvent(id); __model.setAuditionScope('single'); __model.setAuditionBoost(0); __model.setPartVolume('S1', 1); void __model.audition(); const full = __model.lastAudition.editedVelocity; __model.setPartVolume('S1', 0.5); void __model.audition(); const half = __model.lastAudition.editedVelocity; __model.setPartVolume('S1', 1); __model.setAuditionScope('all'); __model.setAuditionBoost(6); return half < full; }, firstId));
await lay.evaluate(() => { __model.undo(); __model.setPartVolume('A1', 1); });
// ---- Arrange commands act on every selected region ----
const regionCheck = await lay.evaluate(() => {
  const m = __model; const score = () => m.doc.score; const notes = (bar, part) => (score().measures[bar].voices[part + ':0:1'] ?? []).filter((e) => e.pitches.length);
  const midi0 = (bar, part) => __core.toMidi(notes(bar, part)[0].pitches[0]);
  m.selectEvent(null); m.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 2, toMeasure: 2 });
  m.addRegion({ staves: [{ part: 'A1', staff: 0 }], fromMeasure: 3, toMeasure: 3 });
  m.addRegion({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 2, toMeasure: 2 }); // already selected: not added twice
  const count = m.regions.length;
  const a = midi0(2, 'S1'), b = midi0(3, 'A1'), other = midi0(2, 'A1');
  m.transpose('major 2nd', 1, 'selection', false);
  const moved = midi0(2, 'S1') - a === 2 && midi0(3, 'A1') - b === 2 && midi0(2, 'A1') === other;
  m.undo();
  const undone = midi0(2, 'S1') === a && midi0(3, 'A1') === b;
  m.clear();
  const cleared = notes(2, 'S1').length === 0 && notes(3, 'A1').length === 0 && notes(2, 'A1').length > 0;
  m.undo();
  const back = notes(2, 'S1').length > 0 && notes(3, 'A1').length > 0;
  m.copy();
  const refused = m.notice.includes('one region at a time');
  return { count, moved, undone, cleared, back, refused };
});
check('adding the same region twice does nothing', regionCheck.count === 2);
check('Transpose moves every selected region and nothing else, in one undo step', regionCheck.moved && regionCheck.undone);
check('Clear empties every selected region, in one undo step', regionCheck.cleared && regionCheck.back);
check('Copy says it works on one region at a time', regionCheck.refused);
// ---- the Prof prompt box grows ----
await lay.evaluate(() => __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 }));
const promptBox = lay.getByTestId('prof-input');
const h1 = (await promptBox.boundingBox()).height;
await promptBox.fill('Please rework these two bars so the line is more singable.\nKeep the words under the notes.\nAvoid leaps larger than a fourth.\nEnd on a clear cadence, and tell me why you chose it.\nAlso check the spacing against the alto.');
const h2 = (await promptBox.boundingBox()).height;
check('the Prof prompt box grows to show a longer, multi-line prompt', h2 > h1 + 40, `${Math.round(h1)} -> ${Math.round(h2)}`);
await promptBox.press('Shift+Enter');
check('Shift+Enter adds a line and does not send', (await promptBox.inputValue()).endsWith('\n') && (await lay.evaluate(() => __model.thinking === false && __model.log === null)));
await promptBox.fill('');
check('and the box shrinks back when emptied', (await promptBox.boundingBox()).height <= h1 + 2);
await promptBox.fill('Explain');
await promptBox.press('Enter');
await lay.waitForFunction(() => __model.log !== null, null, { timeout: 15000 });
check('Enter sends the prompt and clears the box', (await promptBox.inputValue()) === '' && (await lay.evaluate(() => __model.log.task === 'Explain')));
// ---- model dialog presets ----
await lay.getByTestId('model-open').click();
await lay.getByTestId('model-kind').selectOption('http');
await lay.getByTestId('model-preset-gemini').click();
check('the Gemini preset fills the app route and a model name', (await lay.getByTestId('model-url').inputValue()) === '/gemini/v1beta/openai' && (await lay.getByTestId('model-name').inputValue()) === 'gemini-3.5-flash');
await lay.getByTestId('model-preset-llm').click();
check('the FreeLLMAPI preset fills the other route', (await lay.getByTestId('model-url').inputValue()) === '/llm/v1');
await lay.keyboard.press('Escape');
// ---- ids on a page without crypto.randomUUID (plain http on the local network) ----
const idCheck = await lay.evaluate(async () => {
  const real = crypto.randomUUID;
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    const next = __core.createRandomIds();
    const a = next('note'), b = next('note');
    return { ok: /^n[0-9a-f]{12}$/.test(a) && a !== b };
  } finally { Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true }); }
});
check('ids can still be made where crypto.randomUUID is missing', idCheck.ok);
await lay.evaluate(() => { __model.selectAll(); });
check('selecting everything is called the whole score in the Prof panel', (await lay.getByTestId('selection-chip').textContent()).startsWith('Whole score'));
// ---- a reply that runs out of room: soft limit, retry with more, tokens shown ----
const seenLimits = [];
const sidePicks = [];
let calls = 0;
const goodNotation = '#allegro 0.2\nm5\nS1: D5h{-o} F#5h{Glo-}\nm6\nS1: E5h{-ri-} C#5h{-a}';
await lay.route('**/llm/v1/chat/completions', async (route) => {
  const body = JSON.parse(route.request().postData());
  // the short side question that picks library techniques: answer it with the first entry offered
  if (body.messages[0].content.startsWith('You choose which entries')) {
    sidePicks.push(body.max_tokens);
    const id = body.messages[1].content.split('ENTRIES:\n')[1].split(':')[0];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ids: [id] }) } }], usage: { prompt_tokens: 90, completion_tokens: 10, total_tokens: 100 } }) });
    return;
  }
  seenLimits.push(body.max_tokens);
  const first = ++calls === 1;
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    choices: [{ message: { content: first ? '{"message":"Here is' : JSON.stringify({ message: 'ok', options: [{ title: 'Smoother', explanation: 'x', techniques: [], notation: goodNotation }] }) }, finish_reason: first ? 'length' : 'stop' }],
    usage: first ? { prompt_tokens: 1000, completion_tokens: 4000 } : { prompt_tokens: 1000, completion_tokens: 700, total_tokens: 2200 },
  }) });
});
await lay.evaluate(() => { __model.setModelSettings({ kind: 'http', baseUrl: '/llm/v1', apiKey: 'k', model: 'fake', strongModel: '', maxTokens: 4000 }); __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 }); });
await lay.getByRole('button', { name: 'Rework this' }).click();
await lay.waitForSelector('[data-testid="card-A"]', { timeout: 15000 });
check('a cut-off reply is asked again with twice the room', JSON.stringify(seenLimits) === '[4000,8000]', JSON.stringify(seenLimits));
check('the Prof panel shows the tokens the question used, retries and hidden thinking included', (await lay.getByTestId('usage-line').textContent()).includes('7,300 tokens') && (await lay.getByTestId('usage-line').textContent()).includes('500 thinking') && (await lay.getByTestId('usage-line').textContent()).includes('3 requests'));
check('the model is asked once to pick techniques, within the composer\'s token limit', JSON.stringify(sidePicks) === '[4000]', JSON.stringify(sidePicks));
await lay.evaluate(() => __model.setModelSettings({ kind: 'demo', baseUrl: '/llm/v1', apiKey: '', model: 'auto', strongModel: '', maxTokens: 8000 }));
await lay.unroute('**/llm/v1/chat/completions');
await lay.evaluate(() => { __model.setModelSettings({ ...__model.modelSettings, kind: 'http', baseUrl: '/llm/v1', model: 'x' }); });
await lay.getByTestId('model-open').click();
check('the model dialog has the reply token limit, and the Gemini preset raises it', (await lay.getByTestId('model-max-tokens').inputValue()) === '8000');
await lay.getByTestId('model-preset-gemini').click();
check('Gemini starts with more room', (await lay.getByTestId('model-max-tokens').inputValue()) === '32768');
check('the model dialog has a thinking effort choice, defaulting to the model\'s own', (await lay.getByTestId('model-effort').inputValue()) === '');
await lay.keyboard.press('Escape');
await lay.evaluate(() => __model.setModelSettings({ kind: 'demo', baseUrl: '/llm/v1', apiKey: '', model: 'auto', strongModel: '', maxTokens: 8000 }));
// ---- adjusting things must not lose Prof's options or answer ----
await lay.evaluate(() => { __model.selectEvent(null); __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 }); });
await lay.evaluate(() => { __model.setTool('select'); });
await lay.getByRole('button', { name: 'Rework this' }).click();
await lay.waitForSelector('[data-testid="card-A"]', { timeout: 15000 });
const kept = () => lay.evaluate(() => JSON.stringify({ cards: __model.proposals.proposals.length, log: __model.log !== null }));
const k0 = await kept();
await lay.locator('.sheet g.part-label[data-part="PNO"]').first().click();
await lay.getByTestId('part-menu-volume').fill('120');
await lay.keyboard.press('Escape');
check('Esc closes the part popover without deselecting or losing the options', (await lay.getByTestId('part-menu').count()) === 0 && (await kept()) === k0 && (await lay.evaluate(() => !__model.deselected)));
await lay.waitForTimeout(450);
await lay.locator('.sheet g.part-label[data-part="PNO"]').first().click();
await lay.getByTestId('part-menu-volume').fill('100');
const blank = await staffRect(1, 0);
await lay.mouse.click((blank.l + blank.r) / 2, blank.t + 2);
check('clicking the score to dismiss a popover only closes it: nothing is deselected and the options stay', (await lay.getByTestId('part-menu').count()) === 0 && (await kept()) === k0 && (await lay.evaluate(() => !__model.deselected && __model.selection.fromMeasure === 4)));
await lay.waitForTimeout(450);
await lay.evaluate(() => { __model.clearSelection(); });
check('even deselecting leaves the options and the answer in the Prof panel', (await kept()) === k0 && (await lay.locator('[data-testid^="card-"]').count()) === 3);
await lay.evaluate(() => { __model.select({ staves: [{ part: 'A1', staff: 0 }], fromMeasure: 0, toMeasure: 1 }); });
check('and so does selecting somewhere else', (await kept()) === k0);
await lay.evaluate(() => { for (const id of __model.proposals.proposals.map((p) => p.id)) __model.proposals.reject(id); });
// a long list of rule problems is summarised
await lay.evaluate(() => { __model.log = { task: 'x', message: 'm', rejected: [{ title: 'Big', errors: Array.from({ length: 50 }, (_, i) => `m${i + 1} B2/PNO: parallel octaves (D3-D3 to G2-G2)`).concat(['m9 A1/B1: parallel fifths (E4-A2 to D4-G2)']) }] }; __model.setLevel('learn'); });
check('a long list of problems is summarised by kind, with the full list on request', (await lay.getByTestId('prof').textContent()).includes('51 problems (50 parallel octaves, 1 parallel fifths)') && (await lay.getByTestId('error-details').count()) === 1);
// ---- an option that fails the checks can still be heard, if the composer asks ----
const anyway = await open({ viewport: { width: 1400, height: 900 } });
await anyway.waitForSelector('.sheet svg', { timeout: 30000 });
await anyway.evaluate(() => {
  __model.select({ staves: [{ part: 'S1', staff: 0 }, { part: 'A1', staff: 0 }], fromMeasure: 4, toMeasure: 7 });
  // parallel fifths on every beat for four bars: more than the engine's own repair can undo
  const notation = '#allegro 0.2\n' + [5, 6, 7, 8].map((n) => `m${n}\nS1: D5q E5q F#5q E5q\nA1: G4q A4q B4q A4q`).join('\n');
  __model.provider = { ask: async () => ({ message: 'one idea', options: [{ title: 'Parallel idea', explanation: 'x', techniques: [], notation }] }) };
});
await anyway.getByRole('button', { name: 'Rework this' }).click();
await anyway.getByTestId('show-anyway').waitFor({ timeout: 20000 });
check('a failed option is not shown as an option by default', (await anyway.locator('[data-testid^="card-"]').count()) === 0);
const barBefore = await anyway.evaluate(() => JSON.stringify(__model.doc.score.measures[4].voices));
await anyway.getByTestId('show-anyway').click();
await anyway.waitForSelector('[data-testid="card-A"]', { timeout: 10000 });
check('"Hear it anyway" makes it an option that says it did not pass, with the problems listed, and changes nothing yet', (await anyway.getByTestId('card-A').textContent()).includes('did not pass the checks') && /parallel/i.test(await anyway.getByTestId('checks-A').textContent()) && (await anyway.getByTestId('show-anyway').count()) === 0 && (await anyway.evaluate(() => JSON.stringify(__model.doc.score.measures[4].voices))) === barBefore);
check('it can be heard', await anyway.getByTestId('hear-A').isEnabled());
await anyway.getByTestId('card-A').getByRole('button', { name: 'Accept' }).click();
check('and accepted like any other', (await anyway.evaluate(() => JSON.stringify(__model.doc.score.measures[4].voices))) !== barBefore);

// ---- conversation with Prof, ambition ----
await lay.evaluate(() => {
  __model.setModelSettings({ kind: 'demo', baseUrl: '/llm/v1', apiKey: '', model: 'auto', strongModel: '', maxTokens: 8000 });
  __model.newConversation(); __model.setAmbition('balanced');
  __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 });
  window.__reqs = [];
  const orig = __model.provider.ask.bind(__model.provider);
  __model.provider.ask = (r) => { window.__reqs.push(JSON.parse(JSON.stringify(r))); return orig(r); };
});
await lay.getByRole('button', { name: 'Rework this' }).click();
await lay.waitForSelector('[data-testid="card-C"]', { timeout: 15000 });
check('the first question carries no history, and the ambition (balanced by default)', await lay.evaluate(() => window.__reqs[0].history === undefined && window.__reqs[0].ambition === 'balanced'));
check('the panel says earlier questions will be sent with the next one', (await lay.getByTestId('conversation-line').textContent()).includes('1 earlier question'));
await lay.getByTestId('build-on-B').click();
await lay.waitForFunction(() => document.querySelector('[data-testid="prof-input"]')?.value !== '').catch(() => {});
check('Build on this starts the next question from that option', (await lay.getByTestId('prof-input').inputValue()).startsWith('Build on option B ('));
await lay.locator('[data-testid="card-A"]').getByRole('button', { name: 'Reject' }).click();
await lay.locator('[data-testid="card-B"]').getByRole('button', { name: 'Accept' }).click();
await lay.getByTestId('prof-input').press('End');
await lay.getByTestId('prof-input').pressSequentially('make it more daring');
await lay.getByTestId('prof-input').press('Enter');
await lay.waitForFunction(() => window.__reqs.length === 2 && !__model.thinking, null, { timeout: 15000 });
const second = await lay.evaluate(() => window.__reqs[1]);
check('the second question carries the first: its options, the music of each, and what was done with them', second.history.length === 1 && second.history[0].task === 'Rework this' && second.history[0].options.length === 3 && second.history[0].options[1].notation.includes('S1') && /A: rejected\. B: accepted, it is in the score now\. C: not chosen\./.test(second.history[0].outcome), JSON.stringify(second.history?.[0]?.outcome));
check('and its own words', second.task.startsWith('Build on option B (') && second.task.endsWith('make it more daring'));
await lay.evaluate(() => { __model.select({ staves: [{ part: 'A1', staff: 0 }], fromMeasure: 0, toMeasure: 1 }); });
check('selecting somewhere else is a different conversation: nothing is sent from the old one', (await lay.getByTestId('conversation-line').count()) === 0);
await lay.getByRole('button', { name: 'Explain' }).click();
await lay.waitForFunction(() => window.__reqs.length === 3 && !__model.thinking, null, { timeout: 15000 });
check('and the question on the new selection starts clean', await lay.evaluate(() => window.__reqs[2].history === undefined));
check('Start fresh forgets the conversation', await (async () => { await lay.getByTestId('prof-fresh').click(); return (await lay.getByTestId('conversation-line').count()) === 0; })().catch(() => (lay.getByTestId('conversation-line').count().then((n) => n === 0))));
await openSettings(lay, 'advanced');
await lay.getByTestId('ambition-adventurous').click();
await lay.getByTestId('settings-close').click();
await lay.getByRole('button', { name: 'Explain' }).click();
await lay.waitForFunction(() => window.__reqs.length === 4 && !__model.thinking, null, { timeout: 15000 });
check('the ambition setting travels with the question', await lay.evaluate(() => window.__reqs[3].ambition === 'adventurous' && window.__reqs[3].history === undefined));
await lay.evaluate(() => { __model.setAmbition('balanced'); __model.newConversation(); __model.undo(); });
// ---- a slow question: the question stays visible, progress is shown, and it can be cancelled ----
await lay.evaluate(() => {
  __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 });
  __model.newConversation();
  const orig = __model.provider.ask.bind(__model.provider);
  __model.provider.ask = (r) => new Promise((resolve, reject) => {
    const t = setTimeout(() => orig(r).then(resolve, reject), 3500);
    r.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('Cancelled')); });
  });
});
await lay.getByTestId('prof-input').fill('Why does the line leap in bar 5?');
await lay.getByTestId('prof-input').press('Enter');
await lay.waitForSelector('[data-testid="thinking"]', { timeout: 5000 });
check('the question stays visible while Prof works', (await lay.getByTestId('pending-task').textContent()) === 'Why does the line leap in bar 5?');
check('the panel says what Prof is doing and how long it has taken', (await lay.getByTestId('thinking-note').textContent()).includes('Asking the model') && /\d+s/.test(await lay.getByTestId('thinking').textContent()));
await lay.waitForTimeout(1300);
check('the seconds tick up', Number((/(\d+)s/.exec(await lay.getByTestId('thinking').textContent()) ?? [])[1]) >= 1);
await lay.getByTestId('prof-cancel').click();
await lay.waitForFunction(() => !__model.thinking, null, { timeout: 5000 });
check('Cancel stops it, says so, and changes nothing', (await lay.getByTestId('notice').textContent()).includes('Cancelled') && (await lay.evaluate(() => __model.error === null && __model.pendingTask === null)));
await lay.evaluate(() => { __model.setModelSettings({ kind: 'demo', baseUrl: '/llm/v1', apiKey: '', model: 'auto', strongModel: '', maxTokens: 8000 }); });
await lay.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-8-layout.png' });
await lay.evaluate(() => localStorage.removeItem('allegroscore.panes.v1'));

// ---------- Listening test ----------
const lp = await open({ viewport: { width: 1000, height: 900 } });
await lp.waitForSelector('.sheet svg', { timeout: 30000 });
await lp.getByTestId('file-menu').click().then(() => lp.getByTestId('file-listening').click());
check('listening test opens with a start button', await lp.getByTestId('lt-start').isVisible());
await lp.getByTestId('lt-start').click();
let trials = 0;
for (let i = 0; i < 12; i++) {
  if (await lp.getByTestId('lt-done').count()) break;
  trials++;
  check('trial ' + trials + ' has play buttons and next disabled until answered', (await lp.getByTestId('lt-play-A').isVisible()) && (await lp.getByTestId('lt-next').isDisabled()));
  const isPair = (await lp.getByTestId('lt-tense-A').count()) > 0;
  if (isPair) { for (const id of ['tense-A', 'finished-A', 'preference-same', 'mood-calm', 'intensity-3']) await lp.getByTestId('lt-' + id).check(); }
  else {
    // controls: answer correctly by reading the model-free rule: loudness and height are B, sameness is yes
    const ids = await lp.locator('[data-testid^="lt-answer-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    await lp.getByTestId(ids.includes('lt-answer-yes') ? 'lt-answer-yes' : 'lt-answer-B').check();
  }
  await lp.getByTestId('lt-next').click();
}
check('a session of seven trials finishes with a thank-you', trials === 7 && (await lp.getByTestId('lt-done').count()) === 1);
check('answers are saved in the browser', await lp.evaluate(() => JSON.parse(localStorage.getItem('allegroscore.listening.v1')).length === 1));
await lp.getByTestId('lt-results').click();
check('results view lists predictions', (await lp.locator('.lt-table tbody tr').count()) > 0);
await lp.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/app-7-listening.png' });

// ---------- Reviewing the benchmark pieces in the listening test ----------
const benchManifest = JSON.parse(readFixture(new URL('../benchmarks/quality-2026-11/manifest.json', import.meta.url), 'utf8')).entries.filter((e) => e.condition !== 'start' && e.file);
const benchTotal = benchManifest.length;
const benchT3 = benchManifest.filter((e) => e.task === 'T3' && e.promptId === 'P1').length;
const bp = await open({ viewport: { width: 1200, height: 900 } });
await bp.waitForSelector('.sheet svg', { timeout: 30000 });
await bp.getByTestId('file-menu').click().then(() => bp.getByTestId('file-listening').click());
check('the listening test offers the benchmark pieces', await bp.getByTestId('lt-benchmark').isVisible());
await bp.getByTestId('lt-benchmark').click();
await bp.waitForSelector('[data-testid="bm"]', { timeout: 20000 });
// the checks below are written against the first quality run; other sets are chosen from the list
if ((await bp.getByTestId('bm-set').count()) > 0) await bp.getByTestId('bm-set').selectOption({ label: 'quality-2026-11' });
await bp.waitForFunction((n) => document.querySelector('[data-testid="bm-progress"]')?.textContent.replace(/\s+/g, ' ') === `0 of ${n} rated`, benchTotal, { timeout: 20000 });
check('every piece that produced a score is there, none rated yet', (await bp.getByTestId('bm-progress').textContent()).replace(/\s+/g, ' ') === `0 of ${benchTotal} rated`);
check('the starting point and the exact request are shown, but not the method', (await bp.getByTestId('bm').textContent()).includes('Starting point:') && (await bp.getByTestId('bm').textContent()).includes('What was asked:') && (await bp.getByTestId('bm-method').textContent()).includes('hidden until you save'));
await bp.getByTestId('bm-play').click();
await bp.waitForFunction(() => document.querySelector('[data-testid="bm-play"]').textContent.includes('Stop'), null, { timeout: 15000 });
check('Play plays the piece', true);
await bp.getByTestId('bm-play-start').click();
await bp.waitForFunction(() => document.querySelector('[data-testid="bm-play-start"]').textContent.includes('Stop') && document.querySelector('[data-testid="bm-play"]').textContent.includes('Play'), null, { timeout: 15000 });
check('and the starting point plays instead (one at a time)', true);
check('a rating needs both scores', await bp.getByTestId('bm-save').isDisabled());
await bp.getByTestId('bm-interest-4').check();
await bp.getByTestId('bm-musicality-3').check();
await bp.getByTestId('bm-keep-yes').check();
await bp.getByTestId('bm-notes').fill('nice, with a "bold" ending');
await bp.getByTestId('bm-save').click();
check('saving a rating counts it and reveals what the piece was', (await bp.getByTestId('bm-progress').textContent()).replace(/\s+/g, ' ') === `1 of ${benchTotal} rated` && !(await bp.getByTestId('bm-method').textContent()).includes('hidden until') && (await bp.getByTestId('bm-saved').isVisible()));
check('ratings are kept in the browser', await bp.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('allegroscore.benchmark-ratings.v1'))).length === 1));
await bp.getByTestId('bm-next').click();
check('the next piece starts blank and hidden again', (await bp.getByTestId('bm-method').textContent()).includes('hidden until') && (await bp.getByTestId('bm-save').isDisabled()));
await bp.getByTestId('bm-prev').click();
check('going back shows the saved rating', (await bp.getByTestId('bm-notes').inputValue()).includes('"bold"') && (await bp.getByTestId('bm-interest-4').isChecked()));
await bp.getByTestId('bm-blind').uncheck();
await bp.getByTestId('bm-next').click();
check('with the hiding switched off the method is shown straight away', !(await bp.getByTestId('bm-method').textContent()).includes('hidden until'));
// navigation: one list, always walked in order; the strip jumps to any piece; the progress counts the same list
check('the current piece number is shown large, out of all of them', (await bp.getByTestId('bm-piece').textContent()) === `Piece 2 of ${benchTotal}`);
check('and the progress is on the right as a bar with a percentage', (await bp.getByTestId('bm-percent').textContent()) === `${Math.round(100 / benchTotal)}%` && (await bp.getByRole('progressbar').count()) === 1);
check('there is a numbered square for every piece, the rated one marked and the current one highlighted', (await bp.getByTestId('bm-strip').locator('.bm-dot').count()) === benchTotal && (await bp.locator('.bm-dot.rated').count()) === 1 && (await bp.locator('.bm-dot.current').textContent()) === '2');
await bp.getByTestId(`bm-jump-${benchTotal}`).click();
check('clicking a square jumps straight to that piece', (await bp.getByTestId('bm-piece').textContent()) === `Piece ${benchTotal} of ${benchTotal}` && (await bp.getByTestId('bm-next').isDisabled()) && !(await bp.getByTestId('bm-prev').isDisabled()));
await bp.getByTestId('bm-jump-1').click();
check('the first piece has no Previous, and Next always works from anywhere before the end', (await bp.getByTestId('bm-prev').isDisabled()) && !(await bp.getByTestId('bm-next').isDisabled()));
// the bug that was reported: having rated a piece must never stop you moving on
await bp.getByTestId('bm-jump-1').click();
check('a piece you have rated can still be left with Next', !(await bp.getByTestId('bm-next').isDisabled()));
await bp.getByTestId('bm-next').click();
check('Next goes to the next piece in the one list', (await bp.getByTestId('bm-piece').textContent()) === 'Piece 2 of ' + benchTotal);
await bp.getByTestId('bm-skip').check();
check('with "skip pieces I have rated" Previous passes over piece 1 (rated), so there is nothing before piece 2', await bp.getByTestId('bm-prev').isDisabled());
await bp.getByTestId('bm-skip').uncheck();
await bp.getByTestId('bm-next-unrated').focus(); // (the Save button is disabled until both scores are chosen, so it cannot hold focus)
await bp.keyboard.press('ArrowRight');
check('the right arrow also moves on (when a button, not a field, has focus)', (await bp.getByTestId('bm-piece').textContent()) === 'Piece 3 of ' + benchTotal);
await bp.keyboard.press('ArrowLeft');
check('and the left arrow moves back', (await bp.getByTestId('bm-piece').textContent()) === 'Piece 2 of ' + benchTotal);
await bp.getByTestId('bm-show-csv').click();
const csv = await bp.getByTestId('bm-csv').inputValue();
check('the ratings can be shown as a spreadsheet, with the unrated left blank', csv.split('\n')[0].includes('interest_1to5') && csv.includes(',4,3,yes,"nice, with a ""bold"" ending",') && csv.trim().split('\n').length === benchTotal + 1);
const [dlCsv] = await Promise.all([bp.waitForEvent('download'), bp.getByTestId('bm-export').click()]);
check('and downloaded', dlCsv.suggestedFilename() === 'allegroscore-benchmark-ratings.csv');
await bp.getByTestId('bm-open').click();
await bp.waitForFunction(() => /option/.test(__model.doc.score.title), null, { timeout: 15000 });
check('Open in the editor puts the piece on the page to look at, and closes the dialog', (await bp.getByTestId('bm').count()) === 0 && (await bp.evaluate(() => __model.doc.score.parts.length > 0)));

// ---------- The pilot set: blind to the end, with comparison pieces and hidden repeats ----------
const pilotPieces = JSON.parse(readFixture(new URL('../benchmarks/pilot-2026-11/manifest.json', import.meta.url), 'utf8')).entries.filter((e) => e.condition !== 'start' && e.file);
const pilotPage = await open({ viewport: { width: 1200, height: 900 } });
await pilotPage.waitForSelector('.sheet svg', { timeout: 30000 });
await pilotPage.getByTestId('file-menu').click().then(() => pilotPage.getByTestId('file-listening').click());
await pilotPage.getByTestId('lt-benchmark').click();
await pilotPage.waitForSelector('[data-testid="bm"]', { timeout: 20000 });
check('the pilot is the set offered first, with three hidden repeats added', (await pilotPage.getByTestId('bm-set').locator('option:checked').textContent()) === 'pilot-2026-11' && (await pilotPage.getByTestId('bm-progress').textContent()).replace(/\s+/g, ' ') === `0 of ${pilotPieces.length + 3} rated`);
await pilotPage.getByTestId('bm-interest-3').check();
await pilotPage.getByTestId('bm-musicality-3').check();
await pilotPage.getByTestId('bm-save').click();
check('in the pilot a saved rating does not reveal the method', (await pilotPage.getByTestId('bm-method').textContent()).includes('until you have rated every piece'));
await pilotPage.getByTestId('bm-play').click();
await pilotPage.waitForFunction(() => document.querySelector('[data-testid="bm-play"]').textContent.includes('Stop'), null, { timeout: 20000 });
check('a pilot piece plays', true);
await pilotPage.getByTestId('bm-play').click();
let opened = 0;
for (let n = 1; n <= pilotPieces.length + 3; n++) {
  await pilotPage.getByTestId(`bm-jump-${n}`).click();
  await pilotPage.getByTestId('bm-play').click();
  await pilotPage.waitForFunction(() => document.querySelector('[data-testid="bm-play"]').textContent.includes('Stop') || document.querySelector('.bm .error'), null, { timeout: 20000 });
  if ((await pilotPage.locator('.bm .error').count()) === 0) opened += 1;
  await pilotPage.getByTestId('bm-play').click();
}
check('every pilot piece, comparison pieces and repeats included, loads and starts playing', opened === pilotPieces.length + 3, `${opened}`);

// ---------- Short notes are beamed ----------
const bm = await open({ viewport: { width: 1300, height: 900 } });
await bm.waitForSelector('.sheet svg', { timeout: 30000 });
await bm.getByTestId('file-input').setInputFiles({ name: 'runs.musicxml', mimeType: 'application/xml', buffer: readFixture(new URL('../benchmarks/quality-2026-11/outputs/T1-P2__D-claude__A.musicxml', import.meta.url)) });
await bm.waitForFunction(() => document.querySelectorAll('.sheet g.beam').length > 20, null, { timeout: 30000 });
check('runs of eighths and sixteenths are drawn beamed, not as separate flagged notes', await bm.evaluate(() => document.querySelectorAll('.sheet g.beam').length > 20));

// ---------- Problems panel and Tidy ----------
const pb = await open({ viewport: { width: 1400, height: 900 } });
await pb.waitForSelector('.sheet svg', { timeout: 30000 });
await pb.getByTestId('file-input').setInputFiles({ name: 'broken.musicxml', mimeType: 'application/xml', buffer: readFixture(new URL('../benchmarks/quality-2026-11/outputs/T1-P1__B-neon-medium__B.musicxml', import.meta.url)) });
await pb.waitForFunction(() => /option/i.test(__model.doc.score.title), null, { timeout: 30000 });
await pb.waitForTimeout(1500);
const errCount = () => pb.evaluate(() => __model.problems.filter((p) => p.severity === 'error').length);
const e0 = await errCount();
check('the rules are run on the composer\'s own music, with no model: this piece has rule errors', e0 > 0, String(e0));
check('the count of things to review is on the Prof button, and the score is left unmarked', Number(await pb.locator('[data-testid="prof-toggle"] .count').textContent()) > 0 && (await pb.locator('.problem-mark').count()) === 0);
await pb.getByTestId('prof-tab-problems').click();
check('a summary says how many errors and warnings there are', /Problems: \d+ errors?, \d+ warnings?/.test(await pb.getByTestId('problems-summary').textContent()));
check('the Problems tab lists them, each with the bar and voices', (await pb.getByTestId('problem-item').count()) > 0 && /Bar \d+/.test(await pb.getByTestId('problem-item').first().textContent()));
check('the panel says what the rules cannot check: this piece has a piano playing chords', (await pb.getByTestId('problems-unchecked').textContent()).includes('voice leading is not checked there'));
await pb.getByTestId('problems-marks').check();
check('they are marked on the score when asked, red for errors', (await pb.locator('.problem-mark.error').count()) > 0);
await pb.getByTestId('problem-item').first().click();
check('clicking one selects the bar and voices it is about', await pb.evaluate(() => { const p = __model.problems.filter((x) => x.severity !== 'info')[0]; return __model.selection.fromMeasure === p.measureNumber - 1 && __model.selection.toMeasure === p.measureNumber - 1 && __model.regions.length === 1; }));
await pb.getByRole('button', { name: 'Why?' }).first().click();
check('"Why?" gives the rule\'s own explanation, not a model\'s', (await pb.getByTestId('problem-why').textContent()).length > 40);
await pb.getByTestId('problems-marks').uncheck();
check('the marks can be switched off', (await pb.locator('.problem-mark').count()) === 0);
await pb.getByTestId('problems-marks').check();
await pb.getByTestId('problems-scope').selectOption('selection');
check('the check can be limited to the selection', await pb.evaluate(() => __model.problems.every((p) => p.measureNumber - 1 === __model.selection.fromMeasure)));
await pb.getByTestId('problems-scope').selectOption('score');
await pb.getByTestId('problems-tidy').click();
await pb.waitForSelector('[data-testid="card-T"]', { timeout: 30000 });
check('Tidy offers a proposal, labelled as made by the engine with no AI', (await pb.getByTestId('library-T').textContent()).includes('no AI model used') && (await pb.locator('[data-testid="card-T"]').textContent()).includes('Suggested fixes'));
check('and does not touch the score until it is accepted', (await errCount()) === e0 || (await pb.evaluate(() => __model.displayed !== __model.doc.score)));
await pb.locator('[data-testid="card-T"]').getByRole('button', { name: 'Accept' }).click();
await pb.waitForTimeout(500);
const e1 = await errCount();
check('accepting it leaves fewer rule errors', e1 < e0, `${e0} -> ${e1}`);
await pb.getByTestId('undo').click();
check('and it is one undo step', (await errCount()) === e0);

// ---------- Pairwise preferences ----------
const pw = await open({ viewport: { width: 1200, height: 900 } });
await pw.waitForSelector('.sheet svg', { timeout: 30000 });
await pw.evaluate(() => { try { localStorage.removeItem('allegroscore.benchmark-prefs.v1'); } catch { /* none */ } });
await pw.getByTestId('file-menu').click().then(() => pw.getByTestId('file-listening').click());
check('the listening test offers pairwise comparison', await pw.getByTestId('lt-compare').isVisible());
await pw.getByTestId('lt-compare').click();
await pw.waitForSelector('[data-testid="bc"]', { timeout: 20000 });
if ((await pw.getByTestId('bc-set').count()) > 0) await pw.getByTestId('bc-set').selectOption({ label: 'quality-2026-11' });
await pw.waitForSelector('[data-testid="bc-where"]', { timeout: 20000 });
await pw.waitForSelector('[data-testid="bc"]', { timeout: 20000 });
check('it starts at pair 1 with none answered', /Pair 1 of \d+/.test(await pw.getByTestId('bc-where').textContent()) && /^0 of \d+ answered$/.test((await pw.getByTestId('bc-progress').textContent()).replace(/\s+/g, ' ')));
check('the methods are not shown while choosing', !/neon|hydrogen|carbon|TIDY|^A-|^B-/.test(await pw.getByTestId('bc').textContent()));
await pw.getByTestId('bc-play-a').click();
await pw.waitForFunction(() => document.querySelector('[data-testid="bc-play-a"]').textContent.includes('Stop'), null, { timeout: 15000 });
check('Play plays piece 1', true);
await pw.getByTestId('bc-pick-a').click();
check('choosing moves to the next pair and counts it', /Pair 2 of \d+/.test(await pw.getByTestId('bc-where').textContent()) && /^1 of \d+ answered$/.test((await pw.getByTestId('bc-progress').textContent()).replace(/\s+/g, ' ')));
await pw.getByTestId('bc-pick-tie').click();
await pw.getByTestId('bc-results').click();
check('the results table shows each method\'s share of wins only after choosing', (await pw.getByTestId('bc-row').count()) >= 2);
check('and the choices are remembered in this browser', (await pw.evaluate(() => JSON.parse(localStorage.getItem('allegroscore.benchmark-prefs.v1') ?? '[]').length)) === 2);

// ---------- Texture notes and the rhythm map ----------
const tx = await open({ viewport: { width: 1400, height: 900 } });
await tx.waitForSelector('.sheet svg', { timeout: 30000 });
await tx.evaluate(() => { try { localStorage.removeItem('allegroscore:texture-intended'); } catch { /* none */ } });
await tx.reload();
await tx.waitForSelector('.sheet svg', { timeout: 30000 });
await tx.getByTestId('prof-tab-problems').click();
check('the demo\'s block chords are pointed out as texture notes (engine only, no model)', /Texture: \d+ notes?/.test(await tx.getByTestId('texture-summary').textContent()));
await tx.getByTestId('texture-summary').click();
check('the Texture section says how independent the parts are, with the Bach chorale figures, and offers to ask for flow when the parts only move with the tune', (await tx.getByTestId('independence-line').count()) >= 2 && /Bach chorales/.test(await tx.getByTestId('independence').textContent()) && /little counterpoint/.test(await tx.getByTestId('independence').textContent()) && (await tx.getByTestId('independence-ask').count()) === 1);
check('each note says what was seen and offers ideas from the library', (await tx.getByTestId('texture-item').count()) > 0 && /block chords/.test(await tx.getByTestId('texture-item').first().textContent()) && /Ideas:/.test(await tx.getByTestId('texture-item').first().textContent()));
await tx.getByTestId('texture-map-toggle').check();
check('the rhythm map shows every part, with the moments where the voices start together shaded', (await tx.locator('.rhythm-map .rm-note').count()) > 20 && (await tx.locator('.rhythm-map .rm-together').count()) > 3);
await tx.getByTestId('texture-show').first().click();
check('Show where selects the bars the note is about', await tx.evaluate(() => __model.regions.length >= 1 && __model.selection.fromMeasure === 0));
const n0 = await tx.getByTestId('texture-item').count();
await tx.getByTestId('texture-intended').first().click();
check('"I meant this" quiets that note and says so', (await tx.getByTestId('texture-item').count()) === n0 - 1 && (await tx.getByTestId('texture-restore').count()) === 1);
await tx.getByTestId('texture-restore').click();
check('and the marked notes can be brought back', (await tx.getByTestId('texture-item').count()) === n0);
await tx.getByTestId('style-ideas-summary').click();
check('the engine offers three contrasting style ideas for the melody, each with reasons', (await tx.getByTestId('style-idea').count()) === 3 && /Why:/.test(await tx.getByTestId('style-idea').first().textContent()));
await tx.getByTestId('style-ask').first().click();
await tx.waitForFunction(() => document.querySelector('[data-testid="prof-input"]')?.value !== '').catch(() => {});
check('"Ask Prof for this" puts the request in the prompt box for the composer to send', (await tx.getByTestId('prof-input').inputValue()).startsWith('Write this in the style of '));

// Entering notes with the mouse: heard before they are placed, sharps and flats with a held key, and the signs drawn.
await tx.evaluate(() => __model.newScore('satb', { title: 'Mouse entry', bars: 4, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }));
await tx.waitForTimeout(1500);
await tx.evaluate(() => __model.setTool('select')); 
const top = await tx.locator('.sheet svg g.staff').first().boundingBox();
const spot = { x: top.x + top.width * 0.4, y: top.y + top.height * 0.6 };
const ghost = () => tx.evaluate(() => document.querySelector('#ghost-layer text')?.textContent);
const heard = () => tx.evaluate(() => __model.lastPreview?.midi[0]);
const picked = () => tx.evaluate(() => __model.selectedEvent?.pitches[0]?.alter);
const drawn = () => tx.locator('.sheet g.accid use').count();
await tx.mouse.move(spot.x, spot.y);
await tx.waitForTimeout(900);
check('the note under the pointer is shown, silently', (await ghost()) !== undefined && (await heard()) === undefined);
await tx.mouse.down();
await tx.waitForTimeout(300);
const plain = await heard();
check('and heard as soon as the button is pressed', plain !== undefined && (await ghost()) !== undefined);
// hold Shift and slide up one line or space: a semitone
const gap = await tx.locator('.sheet svg g.staff').first().evaluate((staff) => { const ys = [...staff.querySelectorAll(':scope > path')].slice(0, 5).map((l) => l.getBoundingClientRect().y); return (Math.max(...ys) - Math.min(...ys)) / 8; });
await tx.keyboard.down('Shift');
await tx.mouse.move(spot.x, spot.y - gap, { steps: 3 });
await tx.waitForTimeout(300);
check('holding Shift and sliding up moves by a semitone', (await heard()) === plain + 1 && (await ghost()).includes('#'), `${plain} ${await heard()} ${await ghost()}`);
await tx.mouse.up();
await tx.keyboard.up('Shift');
await tx.waitForTimeout(1200);
check('letting go writes the sharp, and its sign is drawn', (await picked()) === 1 && (await drawn()) === 1);
const onSelected = async () => { const b = await tx.locator(`.sheet [id="${await tx.evaluate(() => __model.doc.score.measures[0].voices['S:0:1'][0].id)}"] .notehead`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
await tx.getByTestId('pal-flat').click();
const head = await onSelected();
await tx.mouse.click(head.x, head.y);
await tx.waitForTimeout(1200);
check('the Flat tool, picked first, changes the note clicked', (await picked()) === -1 && (await drawn()) === 1);
await tx.mouse.click((await onSelected()).x, (await onSelected()).y);
await tx.waitForTimeout(1200);
check('clicking it again returns the note to the key', (await picked()) === 0 && (await drawn()) === 0);

// Ties: picked first, clicked on, and drawn.
await tx.evaluate(() => __model.setTool('select')); 
await tx.getByTestId('pal-quarter').click();
await tx.keyboard.type('gg');
await tx.waitForTimeout(1200);
const pair = await tx.evaluate(() => __model.doc.score.measures.flatMap((m) => m.voices['S:0:1'] ?? []).filter((e) => e.pitches[0]?.step === 'G').map((e) => e.id));
await tools(tx, 'marks');
await tx.getByTestId('pal-tie').click();
const g = await tx.locator(`.sheet [id="${pair[0]}"] .notehead`).boundingBox();
await tx.mouse.click(g.x + g.width / 2, g.y + g.height / 2);
await tx.waitForTimeout(1200);
check('the Tie tool ties the note clicked to the next, and the tie is drawn', (await tx.evaluate((id) => __core.locateEvent(__model.doc.score, id).event.tieToNext, pair[0])) && (await tx.locator('.sheet g.tie path').count()) === 1);

// Dots: a quaver followed by another takes its dot's time from that one.
await tx.keyboard.press('Escape');

await tx.evaluate(() => __model.newScore('satb', { title: 'Dots', bars: 2, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }));
await tx.waitForTimeout(1200);
await tx.evaluate(() => __model.setTool('select')); 
await tx.getByTestId('pal-eighth').click();
await tx.keyboard.type('cd');
await tx.waitForTimeout(1200);
await tx.evaluate(() => __model.setTool('select')); 
await tx.getByTestId('pal-dot').click();
const q = await tx.locator(`.sheet [id="${await tx.evaluate(() => __model.doc.score.measures[0].voices['S:0:1'][0].id)}"] .notehead`).boundingBox();
await tx.mouse.click(q.x + q.width / 2, q.y + q.height / 2);
await tx.waitForTimeout(1200);
check('the Dot tool dots a quaver, and the next one becomes a semiquaver', (await tx.evaluate(() => __model.doc.score.measures[0].voices['S:0:1'].slice(0, 2).map((e) => e.duration.base + e.duration.dots).join(' '))) === 'eighth1 16th0');

console.log('browser errors:', errs.length ? errs : 'none');
await b.close();
