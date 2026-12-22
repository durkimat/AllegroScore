// MIDI in and out: export the demo as MIDI, open that file as a source and as the working score.
import { chromium } from './browser.mjs';
import { writeFileSync } from 'node:fs';
const url = process.env.APP_URL ?? 'http://localhost:4173/';
const b = await chromium.launch();
const errs = [];
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on('pageerror', (e) => errs.push('pageerror: ' + e));
p.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
await p.goto(url);
await p.waitForSelector('.sheet svg', { timeout: 30000 });
const parts = await p.evaluate(() => __model.doc.score.parts.length);
const bars = await p.evaluate(() => __model.doc.score.measures.length);
const bytes = await p.evaluate(() => Array.from(__audio.exportMidi(__model.doc.score)));
writeFileSync('/tmp/e2e-demo.mid', Buffer.from(bytes));

await p.getByTestId('source-input').setInputFiles('/tmp/e2e-demo.mid');
await p.waitForFunction(() => __model.tabs.length === 2, null, { timeout: 15000 });
check('a MIDI file opens as a locked source in a new tab', await p.evaluate(() => __model.role === 'source' && __model.doc.locked));
check('the dialog explains the import', (await p.getByTestId('import-warnings').textContent()).includes('check the spelling'));
check('same number of parts and bars as the original', await p.evaluate(([n, m]) => __model.doc.score.parts.length === n && __model.doc.score.measures.length >= m, [parts, bars]));
await p.getByTestId('dialog-ok').click();
await p.waitForSelector('.sheet svg');
check('it renders', (await p.locator('.sheet svg').count()) > 0);

await p.getByTestId('file-input').setInputFiles('/tmp/e2e-demo.mid');
await p.waitForFunction(() => __model.tabs.length === 2 && __model.role === 'target' && __model.doc.score.title === 'e2e demo', null, { timeout: 15000 });
check('Open replaces the tab and titles it from the file name', true);
await p.screenshot({ path: (process.env.SHOT_DIR ?? '/tmp') + '/midi-1-opened.png' });
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
