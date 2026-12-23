// Chat inside the app: the built helper (with a stand-in for `claude`), the built app, and a real browser.
//   APP_URL=http://localhost:4173/ node e2e/helper-chat.e2e.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from './browser.mjs';

const APP_URL = process.env.APP_URL ?? 'http://localhost:4173/';
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : `  [${detail}]`}`); if (!ok) failed++; };

const dir = mkdtempSync(join(tmpdir(), 'allegro-helper-e2e-'));
let output = '';
let helper;
const startHelper = () => {
  helper = spawn(process.execPath, ['packages/mcp/dist/server.mjs', 'helper', '--allow', new URL(APP_URL).origin], {
    env: { ...process.env, ALLEGROSCORE_CLAUDE: resolve('packages/mcp/test/fake-claude.mjs'), ALLEGROSCORE_WORKSPACE: dir, ALLEGROSCORE_CONFIG_DIR: dir },
  });
  helper.stderr.on('data', (d) => { output += d; });
};

const browser = await chromium.launch();
const page = await (await browser.newContext({ firstRun: true, viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
try {
  await page.goto(APP_URL);
  await page.waitForSelector('.sheet svg', { timeout: 30000 });
  await page.getByTestId('welcome-connect').click();
  check('Settings offers the helper command for this app', (await page.getByTestId('helper-command-text').textContent()).includes(`autostart --allow ${new URL(APP_URL).origin}`));
  startHelper();
  await page.getByTestId('chat-setup').filter({ hasText: '✓ The helper is running' }).waitFor({ timeout: 30000 });
  check('and says so once the helper runs', (await page.getByTestId('helper-command-text').count()) === 0);
  await page.getByTestId('settings-close').click();
  await page.getByTestId('starters').waitFor({ timeout: 30000 });
  check('the app connects to the helper by itself and offers to chat', /Claude connected/.test(await page.getByTestId('claude-pill').textContent()), output);
  check('with nothing to copy into another window', (await page.getByTestId('suggestions').count()) === 0 && (await page.getByTestId('claude-write-here').count()) === 0);

  await page.getByTestId('prof-input').fill('Hello Prof');
  await page.getByTestId('chat-send').click();
  await page.getByTestId('chat-claude').filter({ hasText: 'You said: Hello Prof' }).waitFor({ timeout: 20000 });
  check('what was typed and the reply are shown', (await page.getByTestId('chat-you').textContent()) === 'Hello Prof' && (await page.getByTestId('prof-input').inputValue()) === '');

  await page.getByTestId('prof-input').fill('An idea for the alto, please');
  await page.getByTestId('prof-input').press('Enter');
  await page.getByTestId('card-A').waitFor({ timeout: 30000 });
  await page.getByTestId('chat-claude').filter({ hasText: 'one idea' }).waitFor({ timeout: 20000 });
  check('an idea Claude sends appears as a card under the chat', (await page.getByTestId('assistant-A').count()) === 1);
  check('the steps are cleared once it has answered, and bold text is bold', (await page.getByTestId('chat-activity').count()) === 0 && (await page.locator('[data-testid=chat-claude] b').textContent()) === 'one idea');
  check('and the card is in view', await page.getByTestId('hear-A').isVisible() && await page.getByTestId('card-A').evaluate((el) => { const r = el.getBoundingClientRect(); const body = el.closest('.prof-body').getBoundingClientRect(); return r.top < body.bottom - 40 && r.bottom > body.top + 40; }));
  await page.getByTestId('card-A').getByRole('button', { name: 'Accept' }).click();

  const inView = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); const body = el.closest('.prof-body').getBoundingClientRect(); return r.top < body.bottom - 10 && r.bottom > body.top + 10; });
  const say = async (words) => { await page.getByTestId('prof-input').fill(words); await page.getByTestId('prof-input').press('Enter'); await page.getByTestId('chat-busy').waitFor({ state: 'detached', timeout: 30000 }).catch(() => {}); await page.waitForTimeout(300); };
  check('accepting leaves a line where the card was', (await page.getByTestId('chat-note').textContent()) === 'You accepted “Alto walks”.');
  await say('another idea please');
  await say('long please');
  const reply = page.getByTestId('chat-claude').last();
  check('a Markdown reply is drawn as headings, lists and emphasis, not as symbols', (await reply.locator('li').count()) === 5 && (await reply.locator('i').count()) === 1 && !/##|\*\*/.test(await reply.textContent()));
  check('the idea stays where it arrived, above what was said later', await page.evaluate(() => Boolean(document.querySelector('[data-testid^="card-"]').compareDocumentPosition([...document.querySelectorAll('[data-testid="chat-claude"]')].at(-1)) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await say('please fail');
  check('a failure is in view after ideas, with a way to try again', (await inView(page.getByTestId('chat-error'))) && (await page.getByTestId('chat-retry').isVisible()));
  await page.getByTestId('chat-retry').click();
  await page.getByTestId('chat-error').nth(1).waitFor({ timeout: 20000 });
  check('trying again sends the same words', (await page.getByTestId('chat-you').last().textContent()) === 'please fail');

  await page.getByTestId('prof-input').fill('be slow');
  await page.getByTestId('chat-send').click();
  await page.getByTestId('chat-stop').click();
  await page.getByTestId('chat-send').waitFor({ timeout: 20000 });
  check('a long answer can be stopped', (await page.getByTestId('chat-busy').count()) === 0);
  check('and says it was stopped', (await page.getByTestId('chat-note').last().textContent()) === 'Stopped.');
  await page.getByTestId('chat-new').click();
  check('a new conversation clears the chat', (await page.getByTestId('chat-you').count()) === 0 && (await page.getByTestId('starters').count()) === 1);

  await page.getByTestId('prof-input').fill('remember me');
  await page.getByTestId('chat-send').click();
  await page.getByTestId('chat-claude').filter({ hasText: 'You said: remember me' }).waitFor({ timeout: 10000 });
  const said = await page.getByTestId('chat-you').count();
  await page.reload();
  await page.getByTestId('chat-claude').filter({ hasText: 'You said: remember me' }).waitFor({ timeout: 20000 });
  check('the conversation is still there after reloading the page', (await page.getByTestId('chat-you').count()) === said);
  await page.getByTestId('claude-pill').filter({ hasText: 'Claude connected' }).waitFor({ timeout: 20000 });
  await page.getByTestId('prof-input').fill('and after');
  await page.getByTestId('chat-send').click();
  await page.getByTestId('chat-claude').filter({ hasText: 'You said: and after' }).waitFor({ timeout: 10000 });
  check('and can be carried on', (await page.getByTestId('chat-you').count()) === said + 1);

  await page.getByTestId('prof-input').fill('be slow');
  await page.getByTestId('chat-send').click();
  await page.getByTestId('chat-busy').waitFor();
  helper.kill('SIGTERM');
  await page.getByTestId('connect-card').waitFor({ timeout: 20000 });
  await page.getByTestId('chat-off').waitFor({ timeout: 10000 });
  check('and the conversation is still there, saying why the chat is off', (await page.getByTestId('chat-you').count()) > 0 && (await page.getByTestId('chat-error').count()) > 0);
  // Not "Not connected" exactly: on a machine where Claude's own tools are running, the app goes on to ask that one to link.
  check('if the helper stops, the panel no longer says Claude is connected', !/Claude connected/.test(await page.getByTestId('claude-pill').textContent()));
  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  helper?.kill('SIGTERM');
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
