import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Bridge } from './bridge';
import { ClaudeChat } from './chat';
import { createServer } from './index';
import { Session } from './session';

export interface HelperOptions {
  /** The addresses of the AllegroScore app that may connect. Nothing else may. */
  allow: string[];
  claude: string;
  claudeArgs?: string[];
  model?: string;
  session?: Session;
  ports?: { first: number; last: number };
}

/**
 * The long-running program behind the chat inside AllegroScore: the link to the app, and AllegroScore's tools served to the Claude it starts, on this computer only
 * and only to whoever has the secret written for that Claude.
 */
export async function startHelper(options: HelperOptions): Promise<{ close: () => Promise<void>; port: number; code: string }> {
  if (options.allow.length === 0) throw new Error('Say which app may connect: --allow http://address-of-your-AllegroScore');
  const allow = options.allow.map((a) => {
    const url = new URL(a);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`Not a web address: ${a}`);
    return url.origin;
  });
  const session = options.session ?? new Session();
  mkdirSync(session.workspace, { recursive: true });
  const secret = `Bearer ${randomBytes(32).toString('hex')}`;
  const mcpConfig = join(session.workspace, `.helper-mcp-${process.pid}.json`);
  const chat = new ClaudeChat({ command: options.claude, ...(options.claudeArgs ? { prefix: options.claudeArgs } : {}), cwd: session.workspace, mcpConfig, ...(options.model ? { model: options.model } : {}) });
  const bridge = new Bridge({ origins: allow, chat, ...(options.ports ? { ports: options.ports } : {}) });

  const http = createHttpServer((req, res) => {
    const given = Buffer.from(req.headers.authorization ?? '');
    const expected = Buffer.from(secret);
    // a web page always sends Origin, and no web page has any business here
    if (req.headers.origin || given.length !== expected.length || !timingSafeEqual(given, expected)) { res.writeHead(403).end(); return; }
    const { server } = createServer(session, bridge);
    const transport = new StreamableHTTPServerTransport({});
    res.on('close', () => void server.close());
    server.connect(transport).then(() => transport.handleRequest(req, res)).catch((e: Error) => {
      console.error(`Tool request failed: ${e.message}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolve, reject) => { http.once('error', reject); http.listen(0, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
  writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { allegroscore: { type: 'http', url, headers: { Authorization: secret } } } }), { mode: 0o600 });
  const [port, code] = (await bridge.start()).split('-') as [string, string];

  return {
    port: Number(port),
    code,
    close: async () => {
      bridge.close();
      rmSync(mcpConfig, { force: true });
      http.closeAllConnections();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
