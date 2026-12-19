import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Bridge } from './bridge';
import { Session } from './session';
import { INSTRUCTIONS, registerTools } from './tools';

export { Bridge } from './bridge';
export { Session } from './session';

/** The AllegroScore tool server: one score at a time, files only inside the workspace folder. */
export function createServer(session: Session = new Session(), bridge: Bridge = new Bridge()): { server: McpServer; session: Session; bridge: Bridge } {
  const server = new McpServer({ name: 'allegroscore', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  registerTools(server, session, bridge);
  return { server, session, bridge };
}
