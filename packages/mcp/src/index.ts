import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Session } from './session';
import { INSTRUCTIONS, registerTools } from './tools';

export { Session } from './session';

/** The AllegroScore tool server: one score at a time, files only inside the workspace folder. */
export function createServer(session: Session = new Session()): { server: McpServer; session: Session } {
  const server = new McpServer({ name: 'allegroscore', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  registerTools(server, session);
  return { server, session };
}
