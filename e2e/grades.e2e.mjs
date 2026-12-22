// Part difficulty grades: set from the part menu, listed under Problems, kept in the saved file, and the Simplify button offered.
import { chromium } from './browser.mjs';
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
  const r = __core.applyNotation(__model.doc.score, `#allegro 0.2\nm1\n${part}: C5q D5q E5q F5q\nm2\n${part}: C5s D5s E5s F5s G5q A5h\nm3\n${part}: G5q A5q G5q E5q\nm4\n${part}: D5q B4q C5h`, { nextId: __model.nextId, range: { fromMeasure: 0, toMeasure: 3, staves: [{ part, staff: 0 }] } });
  if (r.errors.length) throw new Error(r.errors.join(';'));
  __model.doc.execute({ type: 'batch', commands: r.commands });
  const part0 = __model.doc.score.parts[0].id;
  __model.selection = { staves: [{ part: part0, staff: 0 }], fromMeasure: 0, toMeasure: 3 };
});
const count = () => p.evaluate(() => __model.problems.filter((x) => x.code.startsWith('grade-')).length);
check('an ungraded part has no grade problems', (await count()) === 0);

await p.evaluate(() => { const id = __model.doc.score.parts[0].id; __model.openPartMenu(id, 300, 200); });
await p.getByTestId('part-menu-grade').selectOption('1');
check('the grade is stored on the part', await p.evaluate(() => __model.doc.score.parts[0].grade === 1));
check('fast notes are listed as too hard for grade 1', (await count()) > 0 && await p.evaluate(() => __model.problems.some((x) => x.code === 'grade-rhythm' && /grade 1/.test(x.message))));
check('the Simplify for grade button is offered', await p.getByTestId('simplify-for-grade').isVisible());
check('the task names the problem and the bar', await p.evaluate(() => /bar 2/.test(__model.gradeTask ?? '') && /difficulty grade/.test(__model.gradeTask ?? '')));
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/grades-1.png' });

// saved with our own data and restored
const xml = await p.evaluate(() => __core.writeMusicXml(__model.doc.score, { extended: true }));
check('the grade is in the saved file', /allegroscore-grades/.test(xml));
await p.getByTestId('part-menu-grade').selectOption('8');
check('grade 8 allows it', (await count()) === 0);
await p.getByTestId('part-menu-grade').selectOption('');
check('clearing the grade removes it', await p.evaluate(() => __model.doc.score.parts[0].grade === undefined));
await p.evaluate(() => __model.undo?.());
check('undo brings the grade back', await p.evaluate(() => __model.doc.score.parts[0].grade === 8));
// the whole ensemble at one grade, from Score setup
await p.evaluate(() => { __model.newScore('satb', { title: 'Choir', bars: 4, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }); __model.openDialog('setup'); });
await p.getByTestId('setup-grade-all').selectOption('2');
check('every part gets the grade', await p.evaluate(() => __model.doc.score.parts.length === 4 && __model.doc.score.parts.every((x) => x.grade === 2)));
await p.getByTestId(`part-grade-${await p.evaluate(() => __model.doc.score.parts[1].id)}`).selectOption('5');
check('one part can differ, and the box then says Mixed', await p.evaluate(() => __model.doc.score.parts[1].grade === 5) && (await p.getByTestId('setup-grade-all').inputValue()) === 'mixed');
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
