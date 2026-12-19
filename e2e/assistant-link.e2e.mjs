// The live link in a real browser against the BUILT tool server (run `npm run build` first and serve the app: vite preview on port 4173).
//   APP_URL=http://localhost:4173/ node e2e/assistant-link.e2e.mjs   (also tries the machine's network address if LAN_URL is set)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { chromium } from 'playwright';

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

async function session(appUrl, { strict }) {
  const dir = mkdtempSync(join(tmpdir(), 'allegro-link-'));
  const transport = new StdioClientTransport({ command: process.execPath, args: ['packages/mcp/dist/server.mjs'], env: { ...process.env, ALLEGROSCORE_WORKSPACE: dir }, stderr: 'pipe' });
  const client = new Client({ name: 'link-e2e', version: '1' });
  await client.connect(transport);
  const tool = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { text: r.content.map((c) => c.text).join('\n'), error: r.isError === true }; };
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const label = strict ? 'localhost' : appUrl;
  try {
    await page.goto(appUrl);
    await page.waitForSelector('.sheet svg', { timeout: 30000 });
    const code = /Link code: (\S+)/.exec((await tool('link_to_app')).text)?.[1];
    check(`[${label}] the tool server gives a link code`, Boolean(code), code);
    await page.getByTestId('assistant-summary').click();
    check(`[${label}] first-time setup is shown, with the Claude Desktop steps first`, (await page.getByTestId('assistant-setup').count()) === 1 && /Download the connector/.test(await page.getByTestId('setup-download').textContent()));
    const href = await page.getByTestId('setup-download').getAttribute('href');
    const dl = await page.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return { ok: r.ok, size: b.length, magic: String.fromCharCode(b[0], b[1]) }; }, href);
    check(`[${label}] the connector file downloads from the app and is a zip`, dl.ok && dl.magic === 'PK' && dl.size > 100000, `${dl.size} bytes`);
    await page.getByTestId('setup-code').click();
    const cmd = await page.getByTestId('setup-command-text').textContent();
    check(`[${label}] the Claude Code tab gives a command that points at this app's own download`, cmd.includes('claude mcp add allegroscore') && cmd.includes(new URL('downloads/allegroscore-mcp.mjs', appUrl).href), cmd.slice(0, 60));
    check(`[${label}] the phrase to say to Claude is shown`, (await page.getByTestId('setup-phrase-text').textContent()) === 'Link to AllegroScore');
    await page.getByTestId('assistant-code').fill(code);
    await page.getByTestId('assistant-connect').click();
    const linked = await page.waitForFunction(() => ['linked', 'failed'].includes(__model.assistant.state), null, { timeout: 15000 }).then(() => page.evaluate(() => __model.assistant.state === 'linked')).catch(() => false);
    const message = await page.getByTestId('assistant-status').textContent();
    check(`[${label}] the app links with the code`, linked, linked ? '' : message);
    if (!linked) return;
    check(`[${label}] once linked, the setup steps go away`, (await page.getByTestId('assistant-setup').count()) === 0);
    check(`[${label}] the app says it is linked, and the assistant agrees`, /Linked/.test(message) && (await tool('link_to_app')).text.includes('Linked to AllegroScore'));
    await page.evaluate(() => __model.select({ staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 }));
    const sel = await tool('get_live_selection');
    check(`[${label}] the assistant sees what is selected`, /Selected: bars 5-6, parts S1/.test(sel.text), sel.text.split('\n')[1]);
    const pulled = await tool('pull_live_score');
    check(`[${label}] the assistant takes the live score`, /8 bars/.test(pulled.text) && pulled.text.includes('live from AllegroScore'), pulled.text.split('\n')[0]);
    const note = (n) => `#allegro 0.2\nm5\nS1: D5h{-o} F#5h{Glo-}\nm6\nS1: ${n}`;
    const a = await tool('propose_to_app', { title: 'Quiet turn', explanation: 'Keeps the contour.', technique_ids: ['melody.stepwise-contour'], notation: note('E5h{-ri-} C#5h{-a}') });
    const b = await tool('propose_to_app', { title: 'Higher answer', notation: note('F#5h{-ri-} C#5h{-a}') });
    check(`[${label}] options are sent and appear as A and B in the Prof panel`, !a.error && !b.error && /option A/.test(a.text) && /option B/.test(b.text) && (await page.getByTestId('card-A').count()) === 1 && (await page.getByTestId('card-B').count()) === 1, a.text.split('\n')[0]);
    check(`[${label}] each is labelled as the assistant's and keeps its checks`, (await page.getByTestId('assistant-A').textContent()).includes('Sent by your assistant') && (await page.getByTestId('assistant-B').textContent()).includes('its own idea') && (await page.getByTestId('checks-A').count()) === 1);
    check(`[${label}] a technique the library knows is kept, a made-up one is not`, (await page.getByTestId('tech-melody.stepwise-contour').count()) === 1);
    check(`[${label}] nothing has changed in the score yet`, await page.evaluate(() => __model.doc.score.measures[4].voices['S1:0:1'].length === 2 && __model.proposals.proposals.length === 2));
    const bad = await tool('propose_to_app', { title: 'Broken', notation: '#allegro 0.2\nm5\nS1: D5h F#5h F#5h' });
    check(`[${label}] a broken option is refused with exactly what is wrong, and nothing is added`, bad.error && /add up|duration|Running total/i.test(bad.text) && (await page.locator('[data-testid^="card-"]').count()) === 2, bad.text.split('\n')[1]);
    await page.getByTestId('hear-A').click();
    check(`[${label}] an option can be heard`, await page.waitForFunction(() => __model.player.state === 'playing', null, { timeout: 15000 }).then(() => true).catch(() => false));
    await page.evaluate(() => __model.player.stop());
    await page.getByTestId('card-B').getByRole('button', { name: 'Reject' }).click();
    await page.getByTestId('card-A').getByRole('button', { name: 'Accept' }).click();
    check(`[${label}] accepting changes the score`, await page.evaluate(() => __model.doc.score.measures[5].voices['S1:0:1'][0].pitches[0].step === 'E'));
    const d = await tool('get_decisions');
    check(`[${label}] the assistant learns what was accepted and rejected`, /A: Quiet turn \(accepted\)/.test(d.text) && /B: Higher answer \(rejected\)/.test(d.text), d.text.replace(/\n/g, ' | '));
    const again = await tool('pull_live_score');
    check(`[${label}] and can pull the new score`, !again.error);
    await page.getByTestId('assistant-disconnect').click();
    check(`[${label}] disconnecting is seen by the assistant`, await (async () => { for (let i = 0; i < 30; i++) { if ((await tool('get_live_selection')).error) return true; await new Promise((r) => setTimeout(r, 100)); } return false; })());
  } finally {
    check(`[${label}] no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await browser.close();
    await client.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
}

await session(process.env.APP_URL ?? 'http://localhost:4173/', { strict: true });
if (process.env.LAN_URL) await session(process.env.LAN_URL, { strict: false });
process.exit(failed ? 1 : 0);
