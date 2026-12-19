// Packs the tool server as a Claude Desktop extension (.mcpb, a zip with a manifest) and also copies the bare server file,
// both into packages/app/public/downloads so the app can offer them: node tools/pack-mcpb.mjs
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

// paths are from the repository root, whichever folder this is started from
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => join(root, p);

const server = readFileSync(at('packages/mcp/dist/server.mjs'));
const version = JSON.parse(readFileSync(at('packages/mcp/package.json'), 'utf8')).version;
const manifest = {
  manifest_version: '0.3',
  name: 'allegroscore',
  display_name: 'AllegroScore',
  version,
  description: "Lets Claude use AllegroScore's library of music techniques and its rule checks on your scores, and send options into the app.",
  long_description: 'Runs on your computer only: it reads and writes inside one folder you choose, makes no network requests and holds no keys. Ask Claude to "link to AllegroScore" to send options straight into the app.',
  author: { name: 'AllegroScore' },
  license: 'MIT',
  keywords: ['music', 'notation', 'composition'],
  server: {
    type: 'node',
    entry_point: 'server/server.mjs',
    mcp_config: {
      command: 'node',
      args: ['${__dirname}/server/server.mjs'],
      env: { ALLEGROSCORE_WORKSPACE: '${user_config.workspace_dir}' },
    },
  },
  user_config: {
    workspace_dir: {
      type: 'directory',
      title: 'Workspace folder',
      description: 'The only folder the extension may read and write: put exported scores here, and options it saves appear here.',
      required: true,
      default: '${HOME}/AllegroScore-workspace',
    },
  },
  compatibility: { runtimes: { node: '>=20.0.0' } },
};
mkdirSync(at('packages/app/public/downloads'), { recursive: true });
writeFileSync(
  at('packages/app/public/downloads/allegroscore.mcpb'),
  zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest, null, 2)), 'server/server.mjs': new Uint8Array(server) }),
);
copyFileSync(at('packages/mcp/dist/server.mjs'), at('packages/app/public/downloads/allegroscore-mcp.mjs'));
console.log(`Wrote packages/app/public/downloads/allegroscore.mcpb (v${version}) and allegroscore-mcp.mjs`);
