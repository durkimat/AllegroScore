import { describe, expect, it } from 'vitest';
import { packChat, unpackChat } from './chatStore';

describe('keeping the chat over a reload', () => {
  it('brings back what was said and Claude\'s name for the conversation', () => {
    const back = unpackChat(packChat({ log: [{ kind: 'you', text: 'hi' }, { kind: 'activity', text: 'Reading' }, { kind: 'claude', text: 'hello' }], session: 'abc-1' }));
    expect(back).toEqual({ log: [{ kind: 'you', text: 'hi' }, { kind: 'claude', text: 'hello' }], session: 'abc-1' });
  });

  it('leaves a line where an idea was, and says when an answer was cut off', () => {
    const back = unpackChat(packChat({ log: [{ kind: 'idea', text: 'A' }, { kind: 'you', text: 'and?' }], session: '' }));
    expect(back.log.map((l) => l.kind)).toEqual(['note', 'you', 'note']);
    expect(back.log[0]!.text).toContain('not kept');
  });

  it('keeps only the latest part of a very long one', () => {
    const log = Array.from({ length: 300 }, (_, i) => ({ kind: 'claude' as const, text: String(i) }));
    expect(unpackChat(packChat({ log, session: '' })).log.map((l) => l.text).slice(0, 2)).toEqual(['100', '101']);
  });

  it('starts empty from nothing or from rubbish', () => {
    for (const bad of [null, '', 'not json', '42', '{"log":"x"}']) expect(unpackChat(bad)).toEqual({ log: [], session: '' });
  });
});
