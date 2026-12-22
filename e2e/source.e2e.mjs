// A source score open beside the one being written: Prof's request and the connected assistant both see it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { chromium } from './browser.mjs';

const url = process.env.APP_URL ?? 'http://localhost:4173/';
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
const dir = mkdtempSync(join(tmpdir(), 'allegro-source-'));
const transport = new StdioClientTransport({ command: process.execPath, args: ['packages/mcp/dist/server.mjs'], env: { ...process.env, ALLEGROSCORE_WORKSPACE: dir, ALLEGROSCORE_CONFIG_DIR: dir }, stderr: 'pipe' });
const client = new Client({ name: 'source-e2e', version: '1' });
await client.connect(transport);
const tool = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { text: r.content.map((c) => c.text).join('\n'), error: r.isError === true }; };
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
try {
  await page.goto(url);
  await page.waitForSelector('.sheet svg', { timeout: 30000 });
  check('no source picker while one score is open', (await page.getByTestId('source-picker').count()) === 0);

  // Open the Gloria file as a source, then go back to the demo as the score being written.
  await page.getByTestId('source-input').setInputFiles('packages/core/fixtures/choir-gloria.musicxml');
  await page.waitForFunction(() => __model.tabs.length === 2);
  await page.getByTestId('tab-0').getByRole('button').first().click();
  await page.waitForFunction(() => __model.activeTab === 0);
  check('the new source is chosen automatically and the panel says what is sent', /bars 1.*Gloria/.test(await page.getByTestId('source-chip').textContent()), await page.getByTestId('source-chip').textContent());

  // Choose bars in the source: switch there, select, switch back.
  await page.getByTestId('tab-1').getByRole('button').first().click();
  await page.evaluate(() => __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 1, toMeasure: 2 }));
  await page.getByTestId('tab-0').getByRole('button').first().click();
  check('the chip follows the bars selected in the source', /bars 2-3 of "Gloria \(draft\)", Soprano 1/.test(await page.getByTestId('source-chip').textContent()), await page.getByTestId('source-chip').textContent());

  // Prof: the request carries the source.
  await page.evaluate(() => {
    window.__requests = [];
    __model.provider = { ask: async (r) => { window.__requests.push({ source: r.source, instruments: r.instruments, scope: r.scope }); return { message: 'ok', options: [] }; } };
    __model.setProfSource('model');
  });
  await page.evaluate(() => __model.ask('Write this for clarinet'));
  await page.waitForFunction(() => window.__requests.length > 0, null, { timeout: 15000 });
  const req = await page.evaluate(() => window.__requests[0]);
  check('Prof is given the source bars as notation, with where they come from', req.source && /Gloria/.test(req.source.title) && /bars 2-3/.test(req.source.where) && /#allegro/.test(req.source.notation) && /m2/.test(req.source.notation) && !/m4\b/.test(req.source.notation), JSON.stringify(req.source)?.slice(0, 120));
  check('and only the staff selected there', req.source && /S1/.test(req.source.notation) && !/\nT1:/.test(req.source.notation));
  await page.getByTestId('source-select').selectOption('');
  await page.evaluate(() => __model.ask('Again without a source'));
  await page.waitForFunction(() => window.__requests.length > 1, null, { timeout: 15000 });
  check('choosing "nothing" sends no source', (await page.evaluate(() => window.__requests[1].source)) === undefined);
  await page.getByTestId('source-select').selectOption('1');

  // The assistant link.
  await page.getByTestId('settings-open').click();
  await page.getByTestId('settings-tab-assistant').click();
  const code = /Link code: (\S+)/.exec((await tool('link_to_app')).text)?.[1];
  await page.getByTestId('assistant-manual').locator('summary').click();
  await page.getByTestId('assistant-code').fill(code);
  await page.getByTestId('assistant-connect').click();
  await page.waitForFunction(() => __model.assistant.state === 'linked', null, { timeout: 15000 });
  const sel = await tool('get_live_selection');
  check('the assistant is told about the other open score and that it was chosen', /tab 2: "Gloria \(draft\)" \(locked source\)/.test(sel.text) && /composer chose this/.test(sel.text), sel.text);
  const src = await tool('get_live_source');
  check('get_live_source returns the chosen bars as notation', !src.error && /bars 2-3/.test(src.text) && /#allegro/.test(src.text) && /Read-only/.test(src.text), src.text.split('\n').slice(0, 3).join(' | '));
  const other = await tool('get_live_source', { tab: 2, fromBar: 1, toBar: 1, parts: ['T1'] });
  check('it can read other bars and parts of it', !other.error && /bars 1-1/.test(other.text) && /T1/.test(other.text), other.text.split('\n')[0]);
  const bad = await tool('get_live_source', { tab: 2, fromBar: 40, toBar: 41 });
  check('and refuses bars that do not exist, saying why', bad.error && /not valid/.test(bad.text), bad.text);
  const mine = await tool('get_live_source', { tab: 1 });
  check('it will not read the score being edited as a source', mine.error, mine.text);
  const sourceBefore = await page.evaluate(() => JSON.stringify(__model.tabs[1].doc.score));
  await page.evaluate(() => __model.askClaude('Make a clarinet version'));
  const msg = await page.evaluate(() => __model.claudeMessage.text);
  check('the message handed to Claude mentions the source', /get_live_source/.test(msg) && /bars 2-3/.test(msg), msg.split('\n').slice(0, 4).join(' | '));
  check('nothing changed in the source', (await page.evaluate(() => JSON.stringify(__model.tabs[1].doc.score))) === sourceBefore);
} finally {
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  await browser.close();
  await client.close().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
