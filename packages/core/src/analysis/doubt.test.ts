import { describe, expect, it } from 'vitest';
import { analysisToPrompt, doubtfulChord, type Analysis, type HarmonyEvent } from './analyse';

const event = (over: Partial<HarmonyEvent> & { quality?: NonNullable<HarmonyEvent['chord']>['quality']; inversion?: number } = {}): HarmonyEvent => ({
  bar: 0, beat: 1, startTick: 0, endTick: 960, key: { fifths: 0, mode: 'major' },
  chord: { root: 0, quality: over.quality ?? 'major', tones: [0, 4, 7], inversion: over.inversion ?? 0, confidence: 1 },
  symbol: 'C', roman: 'I', diatonic: true, bass: 0, margin: 0.6, ...over,
});

describe('which chord labels to doubt', () => {
  it('trusts a chord that clearly leads, of a type the engine is good at', () => {
    expect(doubtfulChord(event())).toBe(false);
    expect(doubtfulChord(event({ quality: 'dominant7' }))).toBe(false);
  });

  it('doubts a close call, a weak chord type or a bass that does not fit', () => {
    expect(doubtfulChord(event({ margin: 0.1 }))).toBe(true);
    expect(doubtfulChord(event({ quality: 'diminished' }))).toBe(true);
    expect(doubtfulChord(event({ inversion: -1 }))).toBe(true);
    expect(doubtfulChord(event({ inversion: 3 }))).toBe(true);
  });

  it('marks doubtful chords for the model, offers the other reading, and does not call the harmony fact', () => {
    const sure = event();
    const unsure = event({ bar: 1, symbol: 'Am', roman: 'vi', margin: 0.1, rival: { root: 0, quality: 'major', tones: [0, 4, 7], inversion: 0, confidence: 0.8, score: 0.8 } });
    const analysis: Analysis = { fromMeasure: 0, toMeasure: 1, keys: [{ bar: 0, key: { fifths: 0, mode: 'major' } }], harmony: [sure, unsure], nonChordTones: [], cadences: [{ kind: 'half', bar: 1, beat: 1, chords: 'I - vi' }], lines: [] };
    const text = analysisToPrompt(analysis).join('\n');
    expect(text).not.toMatch(/treat it as fact/);
    expect(text).toContain('m1 beat 1 C (I)');
    expect(text).toContain('m2 beat 1 Am? (vi, or C)');
    expect(text).toContain('(I - vi) (?)');
  });
});
