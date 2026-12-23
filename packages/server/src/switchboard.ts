import { DurableObject } from 'cloudflare:workers';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { NOTATION_GUIDE } from '@allegroscore/ai';
import type { ClientMessage, ServerMessage } from '@allegroscore/ai';
import { ScoreSession } from '@allegroscore/mcp/score-session';
import { HOSTED_INSTRUCTIONS, registerSharedTools } from '@allegroscore/mcp/tools';
import type { Env } from './env';
import { AppRelay } from './relay';
import { loadSession, saveSession } from './session-store';

/**
 * One of these exists for each person: it holds their browser's socket and answers their Claude. Nothing here is shared between people, so one person's work
 * cannot reach or slow another's.
 */
export class Switchboard extends DurableObject<Env> {
  /** The score Claude is working on. Kept in storage too, because this object sleeps between messages. */
  #session = new ScoreSession();
  #relay = new AppRelay(() => this.ctx.getWebSockets()[0]);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(() => loadSession(ctx.storage, this.#session));
    // answered without waking, so an idle tab costs nothing
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"ready","waiting":false}'));
  }

  override async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/link') return this.#link(request);
    if (path === '/forget') {
      await this.ctx.storage.deleteAll();
      this.#session = new ScoreSession();
      for (const ws of this.ctx.getWebSockets()) ws.close(4000, 'access removed');
      return new Response(null, { status: 204 });
    }
    return this.#mcp(request);
  }

  #link(request: Request): Response {
    // the newest tab is the one being worked in
    for (const old of this.ctx.getWebSockets()) old.close(4001, 'opened somewhere else');
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ origin: new URL(request.url).origin });
    return new Response(null, { status: 101, webSocket: client });
  }

  /** "welcome" once their Claude has ever reached us, "pending" until then, so the app can say which. */
  async #greet(ws: WebSocket): Promise<void> {
    const seen = await this.ctx.storage.get<number>('claudeSeen');
    const origin = (ws.deserializeAttachment() as { origin: string }).origin;
    const hello: ServerMessage = seen ? { t: 'welcome', server: 'AllegroScore' } : { t: 'pending', origin };
    ws.send(JSON.stringify(hello));
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    let m: ClientMessage | undefined;
    try {
      m = JSON.parse(message) as ClientMessage;
    } catch {
      return;
    }
    if (m?.t === 'pair' || m?.t === 'hello') await this.#greet(ws);
    else this.#relay.receive(message);
  }

  override webSocketClose(ws: WebSocket): void {
    try { ws.close(); } catch { /* already closed */ }
  }

  async #mcp(request: Request): Promise<Response> {
    // each request stands alone: there is no stream to hold open and no session to end
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
    const first = !(await this.ctx.storage.get('claudeSeen'));
    await this.ctx.storage.put('claudeSeen', Date.now());
    if (first) for (const ws of this.ctx.getWebSockets()) await this.#greet(ws);

    const server = new McpServer({ name: 'allegroscore', version: '0.1.0' }, { instructions: HOSTED_INSTRUCTIONS });
    registerSharedTools(server, this.#session, this.#relay);
    server.registerTool('get_notation_guide', { title: 'How to write AllegroScore notation', description: 'The exact format apply_notation and propose_to_app read. Read it before writing notation.', inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: false } }, () => ({ content: [{ type: 'text', text: NOTATION_GUIDE }] }));
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    await saveSession(this.ctx.storage, this.#session);
    return response;
  }
}
