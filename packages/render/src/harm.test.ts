import { describe, expect, it } from 'vitest';
import { applyCommand, createScoreFromTemplate, createSequentialIds, writeMusicXml } from '@allegroscore/core';
import { VerovioEngine } from './engine';

describe('chord symbols are drawn', () => {
  it('shows chord text above the staff', async () => {
    let s = createScoreFromTemplate('melody', { title: 'T', bars: 2, key: { fifths: 0, mode: 'major' } }, createSequentialIds(1));
    s = applyCommand(s, { type: 'setChords', measureId: s.measures[0]!.id, chords: [{ at: 0, symbol: 'Am7' }, { at: 1920, symbol: 'G/B' }] });
    const engine = await VerovioEngine.create();
    const { svg } = engine.render(writeMusicXml(s), { pageWidth: 1400, scale: 40 } as never);
    expect(svg).toMatch(/class="harm"/);
    expect(svg).toContain('Am7');
    expect(svg).toContain('G/B');
  });
});
