import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './index';

// Standard output carries the protocol: anything for people goes to standard error.
const { server, session, bridge } = createServer();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { bridge.close(); process.exit(0); });
await server.connect(new StdioServerTransport());
// Listen (on this computer only) from the start, so the AllegroScore app can find this assistant by itself: it links only addresses the composer has confirmed.
bridge.start().catch((e: Error) => console.error(`AllegroScore link not available: ${e.message}`));
console.error(`AllegroScore tool server ready. Workspace: ${session.workspace}`);
