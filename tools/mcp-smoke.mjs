// Starts the BUILT tool server the way Claude Desktop or Claude Code would (a child process speaking over standard input and output) and plays a short session.
//   node tools/mcp-smoke.mjs        (after `npm run build`)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const dir = mkdtempSync(join(tmpdir(), 'allegro-smoke-'));
const transport = new StdioClientTransport({ command: process.execPath, args: [process.env.SERVER ?? 'packages/mcp/dist/server.mjs'], env: { ...process.env, ALLEGROSCORE_WORKSPACE: dir }, stderr: 'pipe' });
const client = new Client({ name: 'smoke', version: '1' });
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };
try {
  await client.connect(transport);
  const text = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { text: r.content.map((c) => c.text).join('\n'), error: r.isError === true }; };
  const tools = (await client.listTools()).tools;
  check('the built server starts and lists its tools', tools.length >= 15, `${tools.length} tools`);
  check('it carries the library', (await text('search_techniques', { query: 'suspension' })).text.includes('suspension'));
  check('it starts a score', (await text('new_score', { parts: ['soprano', 'alto', 'tenor', 'bass'], bars: 2, key: 'G major' })).text.includes('2 bars'));
  const r = await text('apply_notation', { notation: '#allegro 0.2\nm1\nS: G4q A4q B4q G4q\nA: D4h D4h\nT: B3h B3h\nB: G2h G2h\nm2\nS: D5w\nA: B4w\nT: G4w\nB: G3w', commit: true });
  check('it takes notation and checks it', r.text.includes('Committed') && /Problems this adds: \d+ errors/.test(r.text), r.text.split('\n')[1]);
  check('it analyses', (await text('analyse')).text.includes('Independence:'));
  check('it saves a file the app can open', (await text('save_score', { file: 'smoke.musicxml' })).text.includes('Saved musicxml'));
} catch (e) {
  check('the session runs', false, String(e));
} finally {
  await client.close().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
