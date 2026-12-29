// Puts the hosted site on Cloudflare, creating whatever is missing, and checks that it works.
//   npm run deploy:test     the copy to try things on
//   npm run deploy:live     the real one
// It is safe to run again: what exists is kept. It asks before touching a Cloudflare account, and every problem says what to do.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SERVER = path.join(ROOT, 'packages/server');
const BANK = 'packages/app/dist/packs/musescore-general/MuseScore_General.sf3';
const BANK_KEY = 'MuseScore_General.sf3';
/** Western Europe. Only a hint, and only used when something is first created. */
const REGION = 'weur';

/** The things only the owner can supply, with where to find each. */
export const SETTINGS = [
  { name: 'ADMIN_EMAILS', ask: 'Your Google email address (you will be the one who invites people)' },
  { name: 'GOOGLE_CLIENT_ID', ask: 'The Client ID from your Google sign-in setup (see docs/DEPLOY.md, step 4)' },
  { name: 'GOOGLE_CLIENT_SECRET', ask: 'The Client secret shown beside it' },
];

export class Stop extends Error {}

export function configFor(template, stage, databaseId, storeId) {
  const name = stage === 'live' ? 'allegroscore' : `allegroscore-${stage}`;
  return {
    ...template,
    name,
    vars: { ENVIRONMENT: stage },
    d1_databases: [{ ...template.d1_databases[0], database_name: name, database_id: databaseId }],
    kv_namespaces: [{ ...template.kv_namespaces[0], id: storeId }],
    r2_buckets: [{ ...template.r2_buckets[0], bucket_name: name }],
  };
}

/**
 * The steps, with everything that reaches outside passed in so they can be tested without an account.
 * wrangler(args, { input, show }) -> { ok, out }
 */
export async function deploy({ stage, wrangler, ask, say, get, build, haveBank, template, saveConfig }) {
  if (stage !== 'test' && stage !== 'live') throw new Stop('Say which copy: "npm run deploy:test" or "npm run deploy:live".');
  const name = configFor(template, stage, '').name;
  const must = (args, problem, options) => {
    const r = wrangler(args, options);
    if (!r.ok) throw new Stop(`${problem}\n\nCloudflare's tool said:\n${r.out.trim().split('\n').slice(-6).join('\n')}`);
    return r.out;
  };

  say('1. Checking your Cloudflare sign-in');
  let who = wrangler(['whoami', '--json']);
  if (!who.ok) {
    say('   A browser window will open. Sign in to the Cloudflare account you want to use, and press Allow.');
    must(['login'], 'Signing in to Cloudflare did not finish. Run the command again.', { show: true });
    who = wrangler(['whoami', '--json']);
  }
  const me = JSON.parse(who.out.slice(who.out.indexOf('{')));
  const accounts = (me.accounts ?? []).map((a) => a.name).join(', ');
  const yes = await ask(`   Signed in as ${me.email ?? 'an unknown address'} (${accounts}). Put AllegroScore here? Type yes`);
  if (yes.trim().toLowerCase() !== 'yes') throw new Stop('Nothing was changed. To use another account run "npx wrangler logout", then this command again.');

  say('2. Databases');
  const databases = () => {
    const out = must(['d1', 'list', '--json'], 'Could not list your databases.');
    return JSON.parse(out.slice(out.indexOf('[')));
  };
  let db = databases().find((d) => d.name === name);
  if (!db) {
    must(['d1', 'create', name, '--location', REGION], 'Could not create the database.');
    db = databases().find((d) => d.name === name);
    if (!db) throw new Stop('The database was created but is not listed yet. Wait a minute and run the command again.');
  }
  // where the record of who has connected their Claude is kept
  const stores = () => {
    const out = must(['kv', 'namespace', 'list'], 'Could not list your key stores.');
    return JSON.parse(out.slice(out.indexOf('[')));
  };
  let store = stores().find((s) => s.title === name);
  if (!store) {
    must(['kv', 'namespace', 'create', name], 'Could not create the key store.');
    store = stores().find((s) => s.title === name);
    if (!store) throw new Stop('The key store was created but is not listed yet. Wait a minute and run the command again.');
  }
  saveConfig(configFor(template, stage, db.uuid, store.id));

  say('3. File storage (for the instrument sounds)');
  const bucket = wrangler(['r2', 'bucket', 'create', name, '--location', REGION]);
  if (!bucket.ok && !/already (exists|own)/i.test(bucket.out)) {
    throw new Stop(`File storage could not be created. In the Cloudflare website open "R2 Object Storage" and turn it on (it may ask for a payment card), then run this again.\n\nCloudflare's tool said:\n${bucket.out.trim().split('\n').slice(-4).join('\n')}`);
  }

  say('4. Building the app');
  build();

  say('5. Preparing the database and publishing');
  must(['d1', 'migrations', 'apply', 'DB', '--remote'], 'The database could not be prepared.');
  const publish = wrangler(['deploy']);
  if (!publish.ok) {
    const onboarding = /https:\/\/dash\.cloudflare\.com\/\S+\/workers\/onboarding/.exec(publish.out)?.[0];
    if (onboarding) throw new Stop(`One thing to do first: a new Cloudflare account has to choose the middle part of its web address (yourname.workers.dev).\nOpen this page, choose a name, then run the same command again. Nothing done so far is lost.\n\n  ${onboarding}`);
    throw new Stop(`Publishing failed.\n\nCloudflare's tool said:\n${publish.out.trim().split('\n').slice(-6).join('\n')}`);
  }
  const published = publish.out;
  const site = /https:\/\/[^\s]+\.workers\.dev/.exec(published)?.[0];
  if (!site) throw new Stop('The site was published, but its address could not be read. Find it in the Cloudflare website under "Workers & Pages".');

  const health = async () => {
    // a new address can take a little while to answer
    for (let i = 0; i < 20; i++) {
      const h = await get(`${site}/healthz`);
      if (h) return h;
      await new Promise((r) => setTimeout(r, i < 2 ? 0 : 3000));
    }
    throw new Stop(`The site at ${site} is not answering yet. Wait a few minutes and run the command again.`);
  };

  say('6. Instrument sounds');
  if ((await health()).checks.soundBank) say('   Already there.');
  else if (haveBank()) {
    say('   Uploading (about 40 MB)…');
    must(['r2', 'object', 'put', `${name}/${BANK_KEY}`, '--file', path.join(ROOT, BANK), '--remote'], 'The instrument sounds could not be uploaded.');
  } else say('   The sound file is missing on this computer. Run "node tools/fetch-soundfont.mjs" and then this command again.');

  say('7. Sign-in settings');
  const listed = wrangler(['secret', 'list', '--format', 'json']);
  const have = listed.ok ? JSON.parse(listed.out.slice(listed.out.indexOf('['))).map((s) => s.name) : [];
  const missing = SETTINGS.filter((s) => !have.includes(s.name));
  if (missing.length > 0) say(`   In your Google sign-in setup, the "Authorised redirect URI" must be exactly:\n   ${site}/auth/google/callback`);
  for (const s of missing) {
    const value = (await ask(`   ${s.ask} (leave empty to do it later)`, { secret: s.name === 'GOOGLE_CLIENT_SECRET' })).trim();
    if (value) must(['secret', 'put', s.name], `${s.name} could not be saved.`, { input: value });
  }

  say('8. Checking the result');
  const { checks } = await health();
  const words = { database: 'Database', soundBank: 'Instrument sounds', signIn: 'Google sign-in', owner: 'Your address as owner' };
  for (const [key, label] of Object.entries(words)) say(`   ${checks[key] ? 'OK     ' : 'NOT YET'} ${label}`);
  const ready = Object.keys(words).every((k) => checks[k]);
  say(ready ? `\nDone. Open ${site}` : `\nPublished at ${site}, but not ready yet. Run the same command again to supply what is missing. (Settings can take a minute to show.)`);
  return { site, ready };
}

async function main() {
  const stage = process.argv[2];
  const configFile = path.join(SERVER, `wrangler.deploy-${stage}.json`);
  const bin = path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js');
  let haveConfig = false;
  const wrangler = (args, { input, show } = {}) => {
    const full = haveConfig ? [...args, '--config', configFile] : args;
    const r = spawnSync(process.execPath, [bin, ...full], {
      cwd: SERVER, input, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: show ? 'inherit' : ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
    });
    return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  };
  const ask = async (question, { secret } = {}) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // keep a secret off the screen: show the question, then nothing that is typed
    if (secret) rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    try {
      return await rl.question(`${question}: `);
    } finally {
      rl.close();
      if (secret) process.stdout.write('\n');
    }
  };
  const get = async (url) => {
    try {
      const body = await (await fetch(url)).json();
      return body?.checks ? body : undefined;
    } catch {
      return undefined;
    }
  };
  const run = (cmd, args, problem) => {
    if (spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' }).status !== 0) throw new Stop(problem);
  };
  await deploy({
    stage,
    wrangler,
    ask,
    say: (line) => console.log(line),
    get,
    build: () => {
      if (!existsSync(path.join(ROOT, 'packages/app/public/packs/musescore-general', BANK_KEY))) spawnSync(process.execPath, ['tools/fetch-soundfont.mjs'], { cwd: ROOT, stdio: 'inherit' });
      run('npm', ['run', 'build'], 'The app could not be built. Nothing was published.');
    },
    haveBank: () => existsSync(path.join(ROOT, BANK)),
    template: JSON.parse(readFileSync(path.join(SERVER, 'wrangler.json'), 'utf8')),
    saveConfig: (config) => {
      writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
      haveConfig = true;
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`\n${e instanceof Stop ? e.message : `Something unexpected went wrong: ${e.stack ?? e}`}`);
    process.exit(1);
  });
}
