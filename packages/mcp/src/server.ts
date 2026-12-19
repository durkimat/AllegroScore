import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './index';

// Standard output carries the protocol: anything for people goes to standard error.
const { server, session, bridge } = createServer();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { bridge.close(); process.exit(0); });
await server.connect(new StdioServerTransport());
console.error(`AllegroScore tool server ready. Workspace: ${session.workspace}`);
