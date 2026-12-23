#!/usr/bin/env node
/* global process, URL, setInterval */
// Stands in for the `claude` program in tests: the same arguments in, the same kind of lines out, and real calls to the tools it is given.
// The message chooses what it does: "idea" sends an option to the app ("three ideas" sends three), "long" answers at length in Markdown, "slow" never finishes, "fail" reports an error, anything else is echoed.
import { appendFileSync, readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const args = process.argv.slice(2);
const after = (name) => args[args.indexOf(name) + 1];
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
if (process.env.FAKE_CLAUDE_LOG) appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify({ args, prompt, apiKey: process.env.ANTHROPIC_API_KEY ?? null })}\n`);

const line = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const event = (e) => line({ type: 'stream_event', event: e });
const say = (text) => {
  event({ type: 'content_block_start', content_block: { type: 'text' } });
  for (const piece of text.match(/.{1,7}/gs)) event({ type: 'content_block_delta', delta: { type: 'text_delta', text: piece } });
};

line({ type: 'system', subtype: 'init', session_id: args.includes('--resume') ? after('--resume') : 'session-1' });
if (prompt.includes('slow')) { say('Thinking about it'); setInterval(() => {}, 1000); }
else if (prompt.includes('fail')) line({ type: 'result', subtype: 'error', is_error: true, result: 'usage limit reached' });
else if (prompt.includes('long')) {
  say(`## Why it sounds flat\n\nThe alto stays on *one note* for two bars.\n\nThree things to try:\n\n- **Move by step** between chords\n- Give it the \`third\` of each chord\n- Let it rest\n\n1. Listen first\n2. Then change one bar\n\n${'A further sentence about the passage, to fill the panel. '.repeat(12)}`);
  line({ type: 'result', subtype: 'success', is_error: false });
}
else if (prompt.includes('idea')) {
  const { url, headers } = JSON.parse(readFileSync(after('--mcp-config'), 'utf8')).mcpServers.allegroscore;
  const client = new Client({ name: 'fake-claude', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
  const call = async (name, input = {}) => {
    event({ type: 'content_block_start', content_block: { type: 'tool_use', name: `mcp__allegroscore__${name}` } });
    const r = await client.callTool({ name, arguments: input });
    return r.content.map((c) => c.text).join('\n');
  };
  say('Let me look.');
  const selection = await call('get_live_selection');
  const part = /Parts: (\S+) = /.exec(selection)?.[1];
  const sent = await call('propose_to_app', { title: 'Alto walks', notation: `#allegro 0.2\nm1\n${part}: C5q C5q C5q C5q` });
  if (prompt.includes('three ideas')) {
    for (const [title, note] of [['Alto rises', 'D5'], ['Alto falls', 'B4']]) await call('propose_to_app', { title, notation: `#allegro 0.2\nm1\n${part}: ${note}q ${note}q ${note}q ${note}q` });
  }
  say(/option A/.test(sent) ? 'I have sent you **one idea**.' : `That did not work: ${sent}`);
  await client.close();
  line({ type: 'result', subtype: 'success', is_error: false });
} else {
  say(`You said: ${prompt}`);
  line({ type: 'result', subtype: 'success', is_error: false });
}
