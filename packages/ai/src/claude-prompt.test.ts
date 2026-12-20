import { describe, expect, it } from 'vitest';
import { claudePrompt } from './claude-prompt';

describe('the message for Claude', () => {
  it('carries the code, the request in the composer\'s words, and what to send back', () => {
    const t = claudePrompt({ task: 'More flow in the lower parts', code: 'ABCD2345', ambition: 'adventurous', selection: 'bars 5-8, Alto' });
    expect(t).toContain('link_to_app with code ABCD2345');
    expect(t).toContain('My request: "More flow in the lower parts"');
    expect(t).toContain('(I have selected bars 5-8, Alto)');
    expect(t).toContain('propose_to_app');
    expect(t).toContain('Be adventurous');
    expect(t.split('\n').filter((l) => /^\d\./.test(l))).toHaveLength(5);
  });
  it('leaves the link step out when the app is already linked', () => {
    const t = claudePrompt({ task: 'Harmonise' });
    expect(t).not.toContain('link_to_app');
    expect(t).toContain('1. Call get_live_selection');
    expect(t).toContain('Be balanced');
  });
  it('tells Claude about an open source score only when there is one', () => {
    expect(claudePrompt({ task: 'x' })).not.toContain('get_live_source');
    const t = claudePrompt({ task: 'Make a clarinet version', source: 'bars 2-3 of "Gloria", Soprano 1' });
    expect(t).toContain('Call get_live_source');
    expect(t).toContain('bars 2-3 of "Gloria", Soprano 1');
  });
});
