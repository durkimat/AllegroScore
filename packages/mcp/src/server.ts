import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { findClaude, installService, parseAllow } from './cli';
import { startHelper } from './helper';
import { createServer } from './index';

const [command, ...args] = process.argv.slice(2);

if (command === 'helper') {
  // The chat inside AllegroScore: this program starts Claude, rather than the other way round.
  const allow = parseAllow(args);
  const helper = await startHelper({ allow, claude: findClaude(), ...(process.env.ALLEGROSCORE_CHAT_MODEL ? { model: process.env.ALLEGROSCORE_CHAT_MODEL } : {}) });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void helper.close().then(() => process.exit(0)));
  console.error(`AllegroScore helper ready for ${allow.join(', ')}. Leave this running and use the Prof panel in the app.`);
} else if (command === 'autostart') {
  const unit = installService(fileURLToPath(import.meta.url), parseAllow(args));
  console.error(`The AllegroScore helper is running and will start when you log in (${unit}).\nTo stop it for good: systemctl --user disable --now allegroscore-helper`);
} else if (command === undefined) {
  // Standard output carries the protocol: anything for people goes to standard error.
  const { server, session, bridge } = createServer();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { bridge.close(); process.exit(0); });
  await server.connect(new StdioServerTransport());
  // Listen (on this computer only) from the start, so the AllegroScore app can find this assistant by itself: it links only addresses the composer has confirmed.
  bridge.start().catch((e: Error) => console.error(`AllegroScore link not available: ${e.message}`));
  console.error(`AllegroScore tool server ready. Workspace: ${session.workspace}`);
} else {
  console.error(`Unknown command "${command}". Use "helper --allow <address>", "autostart --allow <address>", or no command (for Claude to start).`);
  process.exit(2);
}
