import { describe, expect, it } from 'vitest';
import { applyCommand, createScoreFromTemplate, createSequentialIds, applyNotation } from '@allegroscore/core';
import { buildPlayback } from './playback';
import { vowelOf } from './vowels';

describe('vowelOf', () => {
  it('reads Latin syllables', () => {
    expect(['Glo', 'ri', 'a', 'ex', 'cel', 'De', 'lu', 'Ky', 'cæ', 'qui', 'guis', 'Lau'].map(vowelOf)).toEqual(['o', 'i', 'a', 'e', 'e', 'e', 'u', 'i', 'e', 'i', 'i', 'a']);
  });
  it('guesses common English spellings', () => {
    expect(['moon', 'see', 'sea', 'day', 'yes', 'my'].map(vowelOf)).toEqual(['u', 'i', 'i', 'e', 'e', 'i']);
    expect(vowelOf('mm')).toBeUndefined();
  });
});

describe('choir vowels in playback', () => {
  const nextId = createSequentialIds();
  const sing = (vowels: boolean) => {
    const blank = createScoreFromTemplate('satb', { title: 't', bars: 1, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }, nextId);
    const staves = blank.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
    const r = applyNotation(blank, `#allegro 1\nm1\n${blank.parts[0]!.id}: C5q{Glo-} D5q E5q{-ri} F5q\n${blank.parts[1]!.id}: C4w`, { nextId, range: { fromMeasure: 0, toMeasure: 0, staves } });
    expect(r.errors).toEqual([]);
    const pb = buildPlayback(applyCommand(blank, { type: 'batch', commands: r.commands }), { vowels });
    return (i: number) => pb.notes.filter((n) => n.partId === blank.parts[i]!.id).map((n) => n.vowel);
  };
  it('holds a vowel over the notes of its syllable, and leaves a part without words alone', () => {
    const part = sing(true);
    expect(part(0)).toEqual(['o', 'o', 'i', 'i']);
    expect(part(1)).toEqual([undefined]);
  });
  it('gives no vowels unless asked', () => {
    expect(sing(false)(0)).toEqual([undefined, undefined, undefined, undefined]);
  });
});
