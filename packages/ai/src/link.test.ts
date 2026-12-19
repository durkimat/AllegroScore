import { describe, expect, it } from 'vitest';
import { AssistantLink, CODE_LENGTH, newLinkCode, parseLinkCode } from './link';
import type { LinkRequest, ServerMessage } from './link';

/** A stand-in for the browser's WebSocket that lets a test play the server. */
class FakeSocket {
  static last: FakeSocket;
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) { FakeSocket.last = this; }
  open(): void { this.readyState = 1; this.onopen?.(); }
  send(data: string): void { this.sent.push(JSON.parse(data)); }
  close(): void { this.readyState = 3; this.onclose?.(); }
  say(m: ServerMessage): void { this.onmessage?.({ data: JSON.stringify(m) }); }
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const make = (handler: (r: LinkRequest) => Promise<unknown> = async () => 'ok') => {
  let changes = 0;
  const link = new AssistantLink({ appName: 'AllegroScore', handler, onChange: () => { changes++; }, WebSocketImpl: FakeSocket as unknown as typeof WebSocket });
  return { link, changes: () => changes };
};

describe('link codes', () => {
  it('reads port-CODE, with an optional host, and says what is wrong otherwise', () => {
    expect(parseLinkCode('47321-abcd2345')).toEqual({ host: '127.0.0.1', port: 47321, code: 'ABCD2345' });
    expect(parseLinkCode('  studio.local@47330-K3Q8F2XN ')).toEqual({ host: 'studio.local', port: 47330, code: 'K3Q8F2XN' });
    for (const bad of ['', 'hello', '47321', '12-ABCD2345', '99999-ABCD2345', '47321-AB', 'a b@47321-ABCD2345']) expect('error' in parseLinkCode(bad), bad).toBe(true);
  });
  it('makes codes from letters and digits that cannot be misread', () => {
    const code = newLinkCode((n) => Uint8Array.from({ length: n }, (_, i) => i * 37));
    expect(code).toHaveLength(CODE_LENGTH);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]+$/);
  });
});

describe('the app side of the link', () => {
  it('says hello with the code, becomes linked on welcome, answers requests and reports failures as replies', async () => {
    const { link } = make(async (r) => { if (r.op === 'get_score') throw new Error('no score'); return { got: r.op }; });
    link.connect('47321-ABCD2345');
    expect(link.state).toBe('connecting');
    const s = FakeSocket.last;
    expect(s.url).toBe('ws://127.0.0.1:47321');
    s.open();
    expect(s.sent[0]).toEqual({ t: 'hello', code: 'ABCD2345', app: 'AllegroScore' });
    s.say({ t: 'welcome', server: 'AllegroScore tool server' });
    expect(link.state).toBe('linked');
    s.say({ t: 'request', id: 7, request: { op: 'get_selection' } });
    s.say({ t: 'request', id: 8, request: { op: 'get_score' } });
    await tick();
    expect(s.sent.slice(1)).toEqual([{ t: 'reply', id: 7, ok: true, data: { got: 'get_selection' } }, { t: 'reply', id: 8, ok: false, error: 'no score' }]);
  });

  it('answers nothing before it is linked, and shows a refusal', async () => {
    const { link } = make();
    link.connect('47321-ABCD2345');
    const s = FakeSocket.last;
    s.open();
    s.say({ t: 'request', id: 1, request: { op: 'get_score' } });
    await tick();
    expect(s.sent).toHaveLength(1); // only the hello
    s.say({ t: 'denied', reason: 'wrong code' });
    expect(link.state).toBe('failed');
    expect(link.message).toContain('wrong code');
  });

  it('explains a bad code without connecting, notices the assistant leaving, and can disconnect', () => {
    const { link } = make();
    link.connect('nonsense');
    expect(link.state).toBe('failed');
    expect(link.message).toContain('not a link code');
    link.connect('47322-ABCD2345');
    const s = FakeSocket.last;
    s.open();
    s.say({ t: 'welcome', server: 'x' });
    s.close();
    expect(link.state).toBe('off');
    expect(link.message).toContain('disconnected');
    link.connect('47322-ABCD2345');
    FakeSocket.last.open();
    FakeSocket.last.say({ t: 'welcome', server: 'x' });
    link.disconnect();
    expect(link.state).toBe('off');
  });

  it('ignores garbage from the server', () => {
    const { link } = make();
    link.connect('47321-ABCD2345');
    const s = FakeSocket.last;
    s.open();
    s.onmessage?.({ data: 'not json' });
    s.say({ t: 'welcome', server: 'x' });
    s.onmessage?.({ data: '{"t":"request","id":1}' });
    expect(link.state).toBe('linked');
  });
});
