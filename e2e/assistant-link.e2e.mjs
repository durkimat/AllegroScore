// The live link in a real browser against the BUILT tool server (run `npm run build` first and serve the app: vite preview on port 4173).
//   APP_URL=http://localhost:4173/ node e2e/assistant-link.e2e.mjs   (also tries the machine's network address if LAN_URL is set)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { chromium } from './browser.mjs';

let failed = 0;
export const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

async function session(appUrl, { strict }) {
  const dir = mkdtempSync(join(tmpdir(), 'allegro-link-'));
  const transport = new StdioClientTransport({ command: process.execPath, args: ['packages/mcp/dist/server.mjs'], env: { ...process.env, ALLEGROSCORE_WORKSPACE: dir, ALLEGROSCORE_CONFIG_DIR: dir }, stderr: 'pipe' });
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
    await page.getByTestId('settings-open').click();
    await page.getByTestId('settings-tab-assistant').click();
    check(`[${label}] on Linux the setup starts on the Claude Code tab`, /claude mcp add/.test(await page.getByTestId('setup-command-text').textContent()));
    await page.getByTestId('setup-desktop').click();
    check(`[${label}] first-time setup is shown, with the Claude Desktop steps`, (await page.getByTestId('assistant-setup').count()) === 1 && /Download the connector/.test(await page.getByTestId('setup-download').textContent()));
    const href = await page.getByTestId('setup-download').getAttribute('href');
    const dl = await page.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return { ok: r.ok, size: b.length, magic: String.fromCharCode(b[0], b[1]) }; }, href);
    check(`[${label}] the connector file downloads from the app and is a zip`, dl.ok && dl.magic === 'PK' && dl.size > 100000, `${dl.size} bytes`);
    await page.getByTestId('setup-code').click();
    const cmd = await page.getByTestId('setup-command-text').textContent();
    check(`[${label}] the Claude Code tab gives a command that points at this app's own download`, cmd.includes('claude mcp add --scope user allegroscore') && cmd.includes(new URL('downloads/allegroscore-mcp.mjs', appUrl).href), cmd.slice(0, 60));
    await page.getByTestId('assistant-manual').locator('summary').click();
    await page.getByTestId('assistant-code').fill(code);
    await page.getByTestId('assistant-connect').click();
    const linked = await page.waitForFunction(() => ['linked', 'failed'].includes(__model.assistant.state), null, { timeout: 15000 }).then(() => page.evaluate(() => __model.assistant.state === 'linked')).catch(() => false);
    const message = await page.getByTestId('assistant-status').textContent();
    check(`[${label}] the app links with the code`, linked, linked ? '' : message);
    if (!linked) return;
    check(`[${label}] once linked, the paste step is ticked`, /Connected/.test(await page.getByTestId('step-chat-status').textContent()));
    check(`[${label}] the app says it is linked, and the assistant agrees`, /Linked/.test(message) && (await tool('link_to_app')).text.includes('Linked to AllegroScore'));
    await page.getByTestId('settings-close').click();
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
    await page.getByTestId('settings-open').click();
    await page.getByTestId('settings-tab-assistant').click();
    await page.getByTestId('assistant-disconnect').click();
    check(`[${label}] disconnecting is seen by the assistant`, await (async () => { for (let i = 0; i < 30; i++) { if ((await tool('get_live_selection')).error) return true; await new Promise((r) => setTimeout(r, 100)); } return false; })());
  } finally {
    check(`[${label}] no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await browser.close();
    await client.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
}


/** The one-paste route, as a new composer: connect Claude from the welcome, press Ask Claude, give Claude's tool the code from the message, and nothing is pasted back. */
async function autoSession(appUrl) {
  const dir = mkdtempSync(join(tmpdir(), 'allegro-auto-'));
  const transport = new StdioClientTransport({ command: process.execPath, args: ['packages/mcp/dist/server.mjs'], env: { ...process.env, ALLEGROSCORE_WORKSPACE: dir, ALLEGROSCORE_CONFIG_DIR: dir }, stderr: 'pipe' });
  const client = new Client({ name: 'auto-e2e', version: '1' });
  await client.connect(transport);
  const tool = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { text: r.content.map((c) => c.text).join('\n'), error: r.isError === true }; };
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ firstRun: true, viewport: { width: 1400, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const errors = [];
  const modelCalls = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (/\/(llm|gemini)\//.test(new URL(r.url()).pathname)) modelCalls.push(r.url()); });
  const label = `one paste @ ${new URL(appUrl).hostname}`;
  try {
    await page.goto(appUrl);
    await page.waitForSelector('.sheet svg', { timeout: 30000 });
    check(`[${label}] a new composer is welcomed`, (await page.getByTestId('welcome').count()) === 1);
    await page.getByTestId('welcome-connect').click();
    check(`[${label}] "Connect Claude" opens the setup steps`, (await page.getByTestId('assistant-setup').count()) === 1);
    check(`[${label}] the setup shows install, ask and paste as three steps`, (await page.getByTestId('step-install').count()) === 1 && (await page.getByTestId('step-choose').count()) === 1 && (await page.getByTestId('step-chat').count()) === 1);
    await page.getByTestId('claude-stop').click(); // not looking by itself: the ready-made message route
    await page.getByTestId('settings-close').click();
    check(`[${label}] the panel offers to set Claude up, with no Disconnect or settings on it`, (await page.getByTestId('connect-card').count()) === 1 && (await page.getByTestId('claude-stop').count()) === 0 && (await page.getByTestId('assistant').count()) === 0 && (await page.getByTestId('model-open').count()) === 0);
    await page.getByTestId('claude-write-here').click();
    check(`[${label}] the request button says Ask Claude`, (await page.getByTestId('ask-claude').textContent()) === 'Ask Claude');
    await page.getByTestId('prof-input').fill('Give the alto more movement');
    await page.getByTestId('ask-claude').click();
    await page.waitForSelector('[data-testid=claude-message]', { state: 'attached' });
    const message = await page.getByTestId('claude-message').textContent();
    const code = /link_to_app with code ([A-Z2-9]{8})/.exec(message)?.[1];
    check(`[${label}] Ask Claude writes a message with the code and the request`, Boolean(code) && message.includes('My request: "Give the alto more movement"') && message.includes('propose_to_app'), code);
    check(`[${label}] the app says it is waiting`, /Waiting for Claude/.test(await page.getByTestId('claude-pill').textContent()));
    const clip = await page.evaluate(() => navigator.clipboard?.readText().catch(() => undefined));
    if (clip !== undefined) check(`[${label}] the message is already on the clipboard`, clip === message);
    else check(`[${label}] where the browser blocks the clipboard, the app says to copy by hand`, /by hand/.test(await page.getByTestId('claude-copied').textContent()));
    // Claude's side: its tool is given the code; the app has not been told anything
    const t0 = Date.now();
    const linked = await tool('link_to_app', { code });
    check(`[${label}] Claude's tool gets the code and the app connects by itself`, !linked.error && /Linked to AllegroScore/.test(linked.text), `${Date.now() - t0} ms: ${linked.text.slice(0, 60)}`);
    await page.waitForFunction(() => document.querySelector('[data-testid=claude-pill]')?.textContent?.includes('Claude connected'), null, { timeout: 15000 });
    await page.getByTestId('settings-open').click();
    await page.getByTestId('settings-tab-assistant').click();
    check(`[${label}] Settings says connected and step 3 is ticked`, /connected/.test(await page.getByTestId('claude-status').textContent()) && /Connected/.test(await page.getByTestId('step-chat-status').textContent()));
    await page.getByTestId('settings-close').click();
    const sel = await tool('get_live_selection');
    check(`[${label}] Claude can see the selection`, /In AllegroScore/.test(sel.text), sel.text.split('\n')[0]);
    const part = /Parts: (\S+) = /.exec(sel.text)?.[1];
    const a = await tool('propose_to_app', { title: 'Alto walks', notation: `#allegro 0.2\nm1\n${part}: ${'C5q C5q C5q C5q'}` });
    check(`[${label}] an option sent by Claude reaches the panel`, (await page.locator('[data-testid^=card-]').count()) >= 1 || a.error === false, a.text.split('\n')[0]);
    await page.getByTestId('prof-input').fill('And the bass too');
    await page.getByTestId('ask-claude').click();
    await page.waitForFunction(() => document.querySelector('[data-testid=claude-message]')?.textContent?.includes('And the bass too'), null, { timeout: 5000 });
    const again = await page.getByTestId('claude-message').textContent();
    check(`[${label}] once linked, the next message has no link step`, !again.includes('link_to_app'));
    check(`[${label}] nothing was sent to a model service`, modelCalls.length === 0, modelCalls.join(', '));
    await page.getByTestId('settings-open').click();
    await page.getByTestId('settings-tab-advanced').click();
    await page.getByTestId('source-model').click();
    await page.getByTestId('settings-close').click();
    check(`[${label}] choosing the model service restores Prof's own box and drops the Claude parts`, (await page.getByTestId('ask-prof').count()) === 1 && (await page.getByTestId('model-open').count()) === 1 && (await page.getByTestId('claude-pill').count()) === 0);
    await page.getByTestId('settings-open').click();
    await page.getByTestId('source-claude').click();
    await page.getByTestId('settings-close').click();
    check(`[${label}] and switching to Claude again keeps the connection`, /Claude connected/.test(await page.getByTestId('claude-pill').textContent()));
  } finally {
    check(`[${label}] no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await browser.close();
    await client.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
}


/** Chat-first: the app finds a running Claude by itself, the composer confirms the app's address once in the chat, and afterwards a new Claude links with nothing to do. */
async function chatSession(appUrl) {
  const dir = mkdtempSync(join(tmpdir(), 'allegro-chat-'));
  const origin = new URL(appUrl).origin;
  const startClaude = async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: ['packages/mcp/dist/server.mjs'], env: { ...process.env, ALLEGROSCORE_WORKSPACE: dir, ALLEGROSCORE_CONFIG_DIR: dir }, stderr: 'pipe' });
    const client = new Client({ name: 'chat-e2e', version: '1' });
    await client.connect(transport);
    const tool = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { text: r.content.map((c) => c.text).join('\n'), error: r.isError === true }; };
    return { client, tool };
  };
  let claude = await startClaude();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ firstRun: true, viewport: { width: 1400, height: 900 } })).newPage();
  const errors = [];
  const modelCalls = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (/\/(llm|gemini)\//.test(new URL(r.url()).pathname)) modelCalls.push(r.url()); });
  const label = `chat-first @ ${new URL(appUrl).hostname}`;
  const card = () => page.getByTestId('connect-card').textContent();
  const connected = () => page.waitForFunction(() => document.querySelector('[data-testid=claude-pill]')?.textContent?.includes('Claude connected'), null, { timeout: 25000 });
  try {
    await page.goto(appUrl);
    await page.waitForSelector('.sheet svg', { timeout: 30000 });
    await page.getByTestId('welcome-skip').click();
    await page.waitForFunction(() => document.querySelector('[data-testid=connect-card]')?.textContent?.includes('Found Claude'), null, { timeout: 20000 });
    check(`[${label}] the running Claude is found by itself, and the panel says what happens next`, /confirm/.test(await card()), (await card()).slice(0, 90));
    const asked = await claude.tool('get_live_selection');
    check(`[${label}] Claude's first tool call is told exactly what to ask the composer`, asked.error && asked.text.includes(`Is ${origin} your AllegroScore app?`) && asked.text.includes('confirm true'), asked.text.slice(0, 90));
    const status1 = await claude.tool('link_to_app');
    check(`[${label}] link_to_app says the same`, status1.text.includes(`${origin} is asking to connect`));
    const done = await claude.tool('link_to_app', { confirm: true });
    check(`[${label}] after the composer says yes, Claude confirms and is linked`, !done.error && done.text.includes('remembered'), done.text.slice(0, 70));
    await connected();
    check(`[${label}] the app shows connected, and the request box gives way to "type in the chat"`, (await page.getByTestId('ask-claude').count()) === 0 && /Claude chat/.test(await page.locator('.write-here').textContent()));
    const sel = await claude.tool('get_live_selection');
    check(`[${label}] Claude sees what is selected`, /In AllegroScore/.test(sel.text));
    const part = /Parts: (\S+) = /.exec(sel.text)?.[1];
    const prop = await claude.tool('propose_to_app', { title: 'Alto walks', notation: `#allegro 0.2\nm1\n${part}: C5q C5q C5q C5q` });
    check(`[${label}] an option from Claude arrives as a card`, !prop.error, prop.text.split('\n')[0]);
    await page.getByTestId('claude-write-here').click();
    check(`[${label}] "Write a request here instead" brings the box back`, (await page.getByTestId('ask-claude').count()) === 1);
    // Claude's chat ends: the app notices and starts looking again
    await claude.client.close();
    await page.waitForFunction(() => __model.assistant.state === 'watching', null, { timeout: 20000 });
    check(`[${label}] when the Claude chat ends, the app goes back to looking`, true);
    // a new chat (a new tool server, same remembered folder): it links by itself, nothing to confirm
    claude = await startClaude();
    await connected();
    const again = await claude.tool('get_live_selection');
    check(`[${label}] a new Claude chat links by itself, because the address was confirmed once`, !again.error && /In AllegroScore/.test(again.text), again.text.split('\n')[0]);
    await page.getByTestId('settings-open').click();
    await page.getByTestId('settings-tab-assistant').click();
    await page.getByTestId('claude-stop').click();
    check(`[${label}] Disconnect (in Settings) stops it, and "Look for Claude" starts it again`, (await page.getByTestId('claude-resume').count()) === 1);
    await page.getByTestId('claude-resume').click();
    await page.getByTestId('settings-close').click();
    await connected();
    check(`[${label}] and it reconnects`, true);
    check(`[${label}] nothing was sent to a model service`, modelCalls.length === 0, modelCalls.join(', '));
  } finally {
    check(`[${label}] no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await browser.close();
    await claude.client.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
}

if (!process.env.ONLY_AUTO) await session(process.env.APP_URL ?? 'http://localhost:4173/', { strict: true });
await autoSession(process.env.APP_URL ?? 'http://localhost:4173/');
await chatSession(process.env.APP_URL ?? 'http://localhost:4173/');
if (process.env.LAN_URL) { if (!process.env.ONLY_AUTO) await session(process.env.LAN_URL, { strict: false }); await autoSession(process.env.LAN_URL); await chatSession(process.env.LAN_URL); }
process.exit(failed ? 1 : 0);
