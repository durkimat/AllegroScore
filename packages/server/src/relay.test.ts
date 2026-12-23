import { describe, expect, it } from 'vitest';
import { AppRelay } from './relay';

describe('AppRelay', () => {
  const pair = () => {
    const sent: { id: number; request: unknown }[] = [];
    const relay = new AppRelay(() => ({ send: (t) => sent.push(JSON.parse(t) as { id: number; request: unknown }) }));
    return { relay, sent };
  };

  it('asks the app and returns its answer, ignoring noise', async () => {
    const { relay, sent } = pair();
    const asked = relay.request({ op: 'get_selection' });
    relay.receive('not json');
    relay.receive(JSON.stringify({ t: 'reply', id: -1, ok: true, data: 'someone else' }));
    relay.receive(JSON.stringify({ t: 'reply', id: sent[0]!.id, ok: true, data: { bars: 4 } }));
    expect(await asked).toEqual({ bars: 4 });
    expect(sent[0]!.request).toEqual({ op: 'get_selection' });
  });

  it('says what to do when the app is closed, silent or refuses', async () => {
    await expect(new AppRelay(() => undefined).request({ op: 'get_score' })).rejects.toThrow(/not open/);
    const { relay, sent } = pair();
    await expect(relay.request({ op: 'get_score' }, 5)).rejects.toThrow(/did not answer/);
    const asked = relay.request({ op: 'get_score' });
    relay.receive(JSON.stringify({ t: 'reply', id: sent[1]!.id, ok: false, error: 'nothing selected' }));
    await expect(asked).rejects.toThrow('nothing selected');
  });
});
