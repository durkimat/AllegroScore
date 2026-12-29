import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '@allegroscore/techniques';
import { writeMusicXml } from '@allegroscore/core';
import { AssistantLink, linkPortOrder } from '@allegroscore/ai';
import type { DecisionInfo, LinkRequest, SelectionInfo } from '@allegroscore/ai';
import { WebSocket } from 'ws';
import { Bridge, Session, createServer } from './index';

let dir: string;
let client: Client;
let bridge: Bridge;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'allegro-mcp-'));
  bridge = new Bridge({ ports: { first: 47700, last: 47705 }, trustFile: join(dir, 'trusted.json'), patienceMs: 50 });
  const { server } = createServer(new Session(dir), bridge);
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
});
afterEach(() => { bridge.close(); rmSync(dir, { recursive: true, force: true }); });

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text: string }[]; isError?: boolean };
  return { text: r.content.map((c) => c.text).join('\n'), error: r.isError === true };
}

const SATB = ['soprano', 'alto', 'tenor', 'bass'];
const TUNE = '#allegro 0.2\nm1\nS: C5q D5q E5q C5q\nm2\nS: E5q F5q G5h\nm3\nS: G5q E5q D5q B4q\nm4\nS: C5w';
const lower = (bars: string[]) => `#allegro 0.2\n${bars.map((b, i) => `m${i + 1}\n${b}`).join('\n')}`;

describe('the tool server', () => {
  it('offers the tools and resources, and tells a client how to work', async () => {
    const tools = (await client.listTools()).tools.map((t) => t.name);
    expect(tools).toEqual(expect.arrayContaining(['search_techniques', 'get_technique', 'open_score', 'analyse', 'check_rules', 'apply_notation', 'commit_preview', 'save_score', 'tidy_voice_leading', 'harmonise']));
    expect((await client.listTools()).tools.find((t) => t.name === 'apply_notation')?.description).toContain('WITHOUT changing the score');
    expect((await client.listResources()).resources.map((r) => r.uri)).toEqual(expect.arrayContaining(['allegro://notation-guide', 'allegro://catalogue']));
    expect(client.getInstructions()).toContain('trust the notes over them');
    const guide = await client.readResource({ uri: 'allegro://notation-guide' });
    expect(JSON.stringify(guide.contents)).toContain('EVERY voice line in a bar must add up');
  });

  it('reads the library: search, categories, full entries, and honest status', async () => {
    const search = await call('search_techniques', { query: 'suspension that resolves down by step' });
    expect(search.text).toContain('suspension');
    expect(search.text).toMatch(/\[(draft|reviewed|approved)/);
    const cats = await call('list_techniques');
    expect(cats.text).toContain('harmony:');
    expect((await call('list_techniques', { category: 'form' })).text.split('\n').length).toBeGreaterThan(5);
    expect((await call('list_techniques', { category: 'nonsense' })).error).toBe(true);
    const entry = await call('get_technique', { id: LIBRARY.find((t) => t.sources.some((s) => s.kind !== 'original'))!.id });
    expect(entry.text).toContain('Status: draft');
    expect(entry.text).toContain('Outside sources:');
    expect(entry.text).toContain('How: 1.');
    const missing = await call('get_technique', { id: 'suspension.43' });
    expect(missing.error).toBe(true);
    expect(missing.text).toContain('Did you mean');
    expect(JSON.stringify(await client.readResource({ uri: 'allegro://technique/suspension.4-3' }))).toContain('suspension');
  });

  it('works through a whole piece: new score, preview, problems, commit, save, reopen', async () => {
    expect((await call('get_score_info')).error).toBe(true); // nothing open yet, and it says what to do
    const made = await call('new_score', { parts: [...SATB], bars: 4, key: 'C major', title: 'Test tune' });
    expect(made.text).toContain('4 bars');
    expect(made.text).toContain('S = Soprano');
    // the tune goes in and is taken at once
    const tune = await call('apply_notation', { notation: TUNE, commit: true, parts: ['S'] });
    expect(tune.error).toBe(false);
    expect(tune.text).toContain('Committed');
    // a bass that runs in parallel fifths below the tune is reported, and nothing changes until it is committed
    const bad = await call('apply_notation', { notation: lower(['B: F3q G3q A3q F3q', 'B: A3q B3q C4h']), parts: ['B'] });
    expect(bad.error).toBe(false);
    expect(bad.text).toMatch(/Problems this adds: [1-9]\d* errors/);
    expect(bad.text).toContain('parallel fifths');
    const id = /Preview (p\d+)/.exec(bad.text)![1]!;
    expect((await call('get_notation', { from_bar: 1, to_bar: 1, parts: ['B'] })).text).not.toContain('F3q'); // still the old score
    // a good option is saved as a file without being taken
    const good = await call('apply_notation', { notation: lower(['A: G4h G4h\nT: E4h E4h\nB: C3h C3h', 'A: G4h B4h\nT: C4h D4h\nB: C3h G2h']), parts: ['A', 'T', 'B'] });
    expect(good.text).toContain('Problems this adds: 0 errors');
    const goodId = /Preview (p\d+)/.exec(good.text)![1]!;
    const saved = await call('save_score', { file: 'option-a.musicxml', preview_id: goodId });
    expect(saved.text).toContain('not yet part of the score');
    expect(existsSync(join(dir, 'option-a.musicxml'))).toBe(true);
    expect((await call('save_score', { file: 'option-a.musicxml', preview_id: goodId })).text).toContain('already exists');
    expect((await call('save_score', { file: 'option-a.musicxml', preview_id: goodId, overwrite: true })).error).toBe(false);
    // taking the good one makes the other stale
    expect((await call('commit_preview', { preview_id: goodId })).error).toBe(false);
    const stale = await call('commit_preview', { preview_id: id });
    expect(stale.error).toBe(true);
    expect(stale.text).toContain('no longer fits');
    // undo, then midi and notation exports
    expect((await call('undo')).text).toContain('Undid 1 change');
    expect((await call('save_score', { file: 'tune.mid' })).text).toContain('midi');
    expect(readFileSync(join(dir, 'tune.mid')).subarray(0, 4).toString('latin1')).toBe('MThd');
    expect((await call('save_score', { file: 'tune.txt' })).text).toContain('notation');
    // reopen what was saved
    const reopened = await call('open_score', { file: 'option-a.musicxml' });
    expect(reopened.text).toContain('4 bars');
    expect((await call('list_workspace')).text).toContain('option-a.musicxml');
    expect(existsSync(join(dir, '_autosave.musicxml'))).toBe(true);
  });

  it('says exactly what is wrong with notation, completes a short bar, and refuses bars it may not change', async () => {
    await call('new_score', { parts: ['soprano'], bars: 4 });
    const long = await call('apply_notation', { notation: '#allegro 0.2\nm1\nS: C5q D5q E5q F5q G5q' });
    expect(long.error).toBe(true);
    expect(long.text).toContain('Not applied');
    expect(long.text).toContain('Running total');
    expect(long.text).toContain('The score has not changed');
    expect(long.text).toContain('Staff labels in this score: S');
    await call('new_score', { parts: ['soprano', 'piano'], bars: 1 });
    const label = await call('apply_notation', { notation: '#allegro 0.2\nm1\nPNO: C4w' });
    expect(label.text).toContain('Staff labels in this score: S, Pno@1, Pno@2');
    await call('new_score', { parts: ['soprano'], bars: 4 });
    const short = await call('apply_notation', { notation: '#allegro 0.2\nm1\nS: C5q D5q E5q' });
    expect(short.error).toBe(false);
    expect(short.text).toContain('were short, so rests were added');
    const outside = await call('apply_notation', { notation: '#allegro 0.2\nm3\nS: C5w', from_bar: 1, to_bar: 2 });
    expect(outside.error).toBe(true);
    expect(outside.text).toContain('outside the selected range');
    expect((await call('apply_notation', { notation: '#allegro 0.2\nm9\nS: C5w' })).text).toContain('do not exist');
    expect((await call('apply_notation', { notation: 'no bars here' })).text).toContain('no bars');
  });

  it('analyses with honest uncertainty and measures how independent the parts are', async () => {
    await call('new_score', { parts: [...SATB], bars: 4 });
    const block = Array.from({ length: 4 }, (_, i) => `m${i + 1}\nS: C5q D5q E5q D5q\nA: G4q G4q G4q G4q\nT: E4q E4q E4q E4q\nB: C3q C3q C3q C3q`).join('\n');
    expect((await call('apply_notation', { notation: `#allegro 0.2\n${block}`, commit: true })).error).toBe(false);
    const a = await call('analyse');
    expect(a.text).toContain('Key (from the key signature');
    expect(a.text).toContain('Independence:');
    expect(a.text).toContain('little counterpoint');
    expect((await call('analyse', { include: ['harmony'], from_bar: 1, to_bar: 2 })).text).not.toContain('Independence:');
    const rules = await call('check_rules', { overrides: { 'parallel-perfects': 'off' } });
    expect(rules.text).toMatch(/Bars 1-4: \d+ errors/);
    expect((await call('suggest_styles')).text).toMatch(/1\. /);
  });

  it('keeps files inside the workspace', async () => {
    writeFileSync(join(dir, '..', 'outside.musicxml'), '<x/>');
    for (const name of ['../outside.musicxml', '/etc/passwd', '..\\x.musicxml']) {
      const r = await call('open_score', { file: name });
      expect(r.error, name).toBe(true);
      expect(r.text).toMatch(/outside the workspace|is not a MusicXML file|no file/);
    }
    await call('new_score', { parts: ['soprano'], bars: 1 });
    expect((await call('save_score', { file: '../escape.musicxml' })).error).toBe(true);
    expect(existsSync(join(dir, '..', 'escape.musicxml'))).toBe(false);
    // a shortcut inside the workspace that points outside it is refused for reading and for writing
    const elsewhere = mkdtempSync(join(tmpdir(), 'allegro-elsewhere-'));
    writeFileSync(join(elsewhere, 'secret.musicxml'), '<x/>');
    symlinkSync(elsewhere, join(dir, 'link'));
    const read = await call('open_score', { file: 'link/secret.musicxml' });
    expect(read.error).toBe(true);
    expect(read.text).toContain('leads outside the workspace');
    expect((await call('save_score', { file: 'link/new.musicxml' })).error).toBe(true);
    expect(existsSync(join(elsewhere, 'new.musicxml'))).toBe(false);
    rmSync(elsewhere, { recursive: true, force: true });
    rmSync(join(dir, '..', 'outside.musicxml'), { force: true });
  });

  it('refuses unusual requests with a reason a model can act on', async () => {
    await call('new_score', { parts: ['soprano', 'unicorn'], bars: 2 }).then((r) => { expect(r.error).toBe(true); expect(r.text).toContain('Unknown part "unicorn"'); });
    expect((await call('new_score', { parts: ['soprano'], bars: 2, key: 'H major' })).text).toContain('Unknown key');
    await call('new_score', { parts: ['soprano'], bars: 2 });
    expect((await call('get_notation', { parts: ['x'] })).text).toContain('Unknown part id');
    expect((await call('commit_preview', { preview_id: 'p99' })).text).toContain('no preview');
  });
});

describe('the live link, as an assistant uses it', () => {
  const waitFor = async (ok: () => boolean) => { const t0 = Date.now(); while (!ok()) { if (Date.now() - t0 > 3000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
  /** A stand-in for the app: it answers the way the real one does, with a small score of its own. */
  function fakeApp() {
    const requests: LinkRequest[] = [];
    const decisions: DecisionInfo[] = [];
    const seed = new Session(mkdtempSync(join(tmpdir(), 'allegro-app-')));
    seed.create({ parts: ['soprano', 'alto'], bars: 4, key: 'D major', title: 'Live score' });
    const link = new AssistantLink({
      appName: 'AllegroScore',
      onChange: () => undefined,
      handler: async (r) => {
        requests.push(r);
        if (r.op === 'get_selection') return { title: 'Live score', bars: 4, parts: [{ id: 'S', name: 'Soprano', staves: 1 }, { id: 'A', name: 'Alto', staves: 1 }], selection: { fromBar: 2, toBar: 3, parts: ['A'] } } satisfies SelectionInfo;
        if (r.op === 'get_score') return { musicxml: writeMusicXml(seed.need(), { extended: true }) };
        if (r.op === 'get_decisions') return decisions;
        if (!r.notation.includes('m2')) throw new Error('Not applied. The notation has problems:\n- m1: outside the allowed bars');
        decisions.push({ id: 'A', title: r.title, sentAt: 'now', status: 'pending' });
        return { optionId: 'A', errors: 0, warnings: 1, lines: ['warning: m3 S/A: example'] };
      },
    });
    return { link, requests, decisions };
  }

  it('links an app that finds the server by itself once the composer has confirmed its address in the chat, and links it without asking afterwards', async () => {
    const where = await bridge.start();
    const port = Number(where.split('-')[0]);
    const origin = 'http://192.168.1.50:4173';
    const pair = (p: number) => new Promise<{ ws: WebSocket; got: { t: string }[] }>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${p}`, { origin });
      const got: { t: string }[] = [];
      ws.on('message', (d) => got.push(JSON.parse(d.toString()) as { t: string }));
      ws.on('open', () => { ws.send(JSON.stringify({ t: 'pair', app: 'AllegroScore' })); resolve({ ws, got }); });
    });
    const { ws, got } = await pair(port);
    await waitFor(() => got.some((m) => m.t === 'pending'));
    // the assistant's first tool call tells it exactly what to ask the composer
    const asked = await call('get_live_selection');
    expect(asked.error).toBe(true);
    expect(asked.text).toContain(`Is ${origin} your AllegroScore app?`);
    const status = await call('link_to_app');
    expect(status.text).toContain(`${origin} is asking to connect`);
    expect(status.text).toContain('confirm true');
    const done = await call('link_to_app', { confirm: true });
    expect(done.error).toBeFalsy();
    expect(done.text).toContain(`linked to the AllegroScore app at ${origin}`);
    await waitFor(() => got.some((m) => m.t === 'welcome'));
    expect(bridge.linked).toBe(true);
    const nothing = await call('link_to_app', { confirm: true });
    expect(nothing.text).not.toContain('Confirmed');
    ws.close();
  });

  it('takes the code the app made and links without anything being pasted', async () => {
    const mine = 'KQ7M2XWD';
    const app = fakeApp();
    // the app finds the waiting server by itself and says hello with its own code
    const linking = call('link_to_app', { code: mine });
    // (the app retries until the server is listening, as its search does)
    for (let i = 0; i < 40 && app.link.state !== 'linked'; i++) { app.link.connect(`${linkPortOrder(mine, { first: 47700, last: 47705 })[0]}-${mine}`); await new Promise((r) => setTimeout(r, 75)); }
    const r = await linking;
    expect(r.error).toBeFalsy();
    expect(r.text).toContain('Linked to AllegroScore');
    expect(bridge.linked).toBe(true);
    const bad = await call('link_to_app', { code: 'nope' });
    expect(bad.error).toBe(true);
    expect(bad.text).toContain('not a code the AllegroScore app made');
  });

  it('gives a code, links, reads the selection and the live score, and sends options', async () => {
    const before = await call('get_live_selection');
    expect(before.error).toBe(true);
    expect(before.text).toContain('link_to_app');
    const first = await call('link_to_app');
    const code = /Link code: (\d+-[A-Z2-9]{8})/.exec(first.text)![1]!;
    expect(first.text).toContain('Settings > Assistant');
    const app = fakeApp();
    app.link.connect(code);
    await waitFor(() => app.link.state === 'linked');
    expect((await call('link_to_app')).text).toContain('Linked to AllegroScore');
    const selected = await call('get_live_selection');
    expect(selected.text).toContain('Live score');
    expect(selected.text).toContain('Selected: bars 2-3, parts A.');
    const pulled = await call('pull_live_score');
    expect(pulled.text).toContain('4 bars');
    expect(pulled.text).toContain('From file: live from AllegroScore');
    expect(pulled.text).toContain('Theory rules from the library in force here'); // the assistant gets the rules without asking
    expect(pulled.text).not.toContain('Piano:'); // no keyboard part, so no piano rules or guide
    expect((await call('get_notation', { from_bar: 1, to_bar: 1 })).error).toBe(false); // the pulled score is the working score now
    const sent = await call('propose_to_app', { notation: '#allegro 0.2\nm2\nA: D4w', title: 'Held alto', explanation: 'A pedal.', technique_ids: ['harmony.pedal-point', 'nonsense.id'], parts: ['A'] });
    expect(sent.error).toBe(false);
    expect(sent.text).toContain('option A');
    expect(sent.text).toContain('Nothing in the score has changed');
    const req = app.requests.find((r) => r.op === 'propose') as Extract<LinkRequest, { op: 'propose' }>;
    expect(req).toMatchObject({ fromBar: 2, toBar: 2, parts: ['A'], title: 'Held alto' });
    expect(req.techniques).toEqual(['harmony.pedal-point', 'nonsense.id']); // the app, which knows the library, decides which ids to show
    const refused = await call('propose_to_app', { notation: '#allegro 0.2\nm1\nS: C5w', title: 'x' });
    expect(refused.error).toBe(true);
    expect(refused.text).toContain('outside the allowed bars');
    expect((await call('get_decisions')).text).toContain('A: Held alto (pending)');
    expect((await call('propose_to_app', { notation: 'no bars', title: 'x' })).error).toBe(true);
  });

  it('tells the assistant when the app has gone', async () => {
    const code = /Link code: (\S+)/.exec((await call('link_to_app')).text)![1]!;
    const app = fakeApp();
    app.link.connect(code);
    await waitFor(() => app.link.state === 'linked');
    app.link.disconnect();
    await waitFor(() => !bridge.linked);
    const r = await call('get_live_selection');
    expect(r.error).toBe(true);
    expect(r.text).toContain('not linked');
  });
});

