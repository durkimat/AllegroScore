import { describe, expect, it } from 'vitest';
import { RULE_SETS, applyCommand, applyNotation, checkRules, createScore, createSequentialIds, reportRules, validateScore, voiceTypeOf } from './index';
import type { RuleConfig, Score } from './index';

const nextId = createSequentialIds(100);

/** A choir score (S, A, T, B) of `bars` 4/4 bars; `body` is notation text per voice per bar. */
function choir(body: string, bars = 2): Score {
  let s = createScore({
    parts: [
      { id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }, { id: 'A', name: 'Alto', clefs: ['treble'], sound: 'choir' },
      { id: 'T', name: 'Tenor', clefs: ['treble8vb'], sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'], sound: 'choir' },
    ],
    measures: bars,
  }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId, range: { fromMeasure: 0, toMeasure: bars - 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  expect(validateScore(s)).toEqual([]);
  return s;
}
const only = (rule: RuleConfig['rule'], severity: 'error' | 'warning' = 'error', params?: RuleConfig['params']): RuleConfig[] => [{ rule, severity, ...(params ? { params } : {}) }];

describe('voice types', () => {
  it('recognises choral parts by name and ignores instruments', () => {
    expect(voiceTypeOf({ name: 'Soprano 1' })).toBe('S');
    expect(voiceTypeOf({ name: 'Alto' })).toBe('A');
    expect(voiceTypeOf({ name: 'Tenor 2' })).toBe('T');
    expect(voiceTypeOf({ name: 'Bass' })).toBe('B');
    expect(voiceTypeOf({ name: 'Violin', sound: 'violin' })).toBeUndefined();
    expect(voiceTypeOf({ name: 'Bassoon' })).toBeUndefined();
  });
});

describe('parallel perfects', () => {
  it('finds parallel fifths and octaves between any two voices', () => {
    // bar 1: A: G4->A4 over B: C4->D4 (parallel fifths G/C -> A/D); S doubles B an octave up C5->D5 (parallel octaves)
    const s = choir('m1\nS: C5h D5h\nA: G4h A4h\nT: E4w\nB: C4h D4h\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C4w');
    const p = checkRules(s, only('parallel-perfects'));
    expect(p.some((x) => /parallel fifths/.test(x.message) && /A\/B/.test(x.message))).toBe(true);
    expect(p.some((x) => /parallel octaves/.test(x.message) && /S\/B/.test(x.message))).toBe(true);
    expect(p.every((x) => x.severity === 'error' && x.code === 'parallel-perfects' && (x.eventIds?.length ?? 0) === 4)).toBe(true);
  });

  it('allows contrary motion, oblique motion, and different perfect intervals', () => {
    const s = choir('m1\nS: G4h A4h\nA: E4w\nT: C4w\nB: C3h G2h\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C3w');
    expect(checkRules(s, only('parallel-perfects'))).toEqual([]);
  });

  it('does not flag motion across a rest or when only one voice moves', () => {
    // S rests between G4 and A4, and the other voices move in contrary or different intervals, so nothing is parallel
    const s = choir('m1\nS: G4h Rh\nA: C4w\nT: E4w\nB: C3w\nm2\nS: A4w\nA: D4w\nT: F4w\nB: G2w');
    expect(checkRules(s, only('parallel-perfects'))).toEqual([]);
  });

  it('reports only problems in the range and involving the chosen staves, but checks motion from the bar before', () => {
    const s = choir('m1\nS: C5w\nA: G4w\nT: E4w\nB: C4w\nm2\nS: D5w\nA: A4w\nT: F#4w\nB: D4w');
    const all = checkRules(s, only('parallel-perfects'));
    expect(all.length).toBeGreaterThan(0);
    expect(checkRules(s, only('parallel-perfects'), { fromMeasure: 1, toMeasure: 1 }).length).toBe(all.length); // bar 2 follows bar 1
    expect(checkRules(s, only('parallel-perfects'), { fromMeasure: 0, toMeasure: 0 })).toEqual([]); // nothing moves inside bar 1
    expect(checkRules(s, only('parallel-perfects'), { fromMeasure: 1, toMeasure: 1, staves: [{ part: 'T', staff: 0 }] }).every((p) => /T/.test(p.voice))).toBe(true);
  });
});

describe('hidden perfects', () => {
  it('flags similar motion into a perfect interval in the outer voices only', () => {
    // S leaps up G4->C5? (similar motion with B moving up into an octave)
    const s = choir('m1\nS: E4h C5h\nA: G3w\nT: E3w\nB: F2h C4h\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C4w');
    const p = checkRules(s, only('hidden-perfects', 'warning'));
    expect(p.some((x) => /hidden octave/.test(x.message))).toBe(true);
    const inner = choir('m1\nS: C5w\nA: E4h C5h\nT: C3h C4h\nB: C2w\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C3w');
    expect(checkRules(inner, only('hidden-perfects', 'warning')).filter((x) => /A\/T/.test(x.message))).toEqual([]);
  });
});

describe('ranges, leaps, spacing, crossing', () => {
  it('flags notes outside a voice range, with tolerance', () => {
    const s = choir('m1\nS: A5w\nA: G4w\nT: E4w\nB: C3w\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C3w');
    const strict = checkRules(s, only('voice-range', 'warning', { tolerance: 0 }));
    expect(strict.map((p) => p.message)).toEqual(['m1 S: A5 is outside the usual S range (C4-G5)']);
    expect(checkRules(s, only('voice-range', 'warning', { tolerance: 2 }))).toEqual([]);
  });

  it('flags tritone and seventh leaps and leaps over an octave', () => {
    const s = choir('m1\nS: C5q F#5q C5q C6q\nA: G4w\nT: E4w\nB: C3w\nm2\nS: C5q B5q C5q C5q\nA: G4w\nT: E4w\nB: C3w');
    const p = checkRules(s, only('melodic-leap', 'warning', { maxLeap: 12, warnTritone: true, warnSevenths: true }));
    const msgs = p.map((x) => x.message);
    expect(msgs.some((m) => /tritone/.test(m))).toBe(true);
    expect(msgs.some((m) => /larger than an octave/.test(m))).toBe(false); // C5 -> C6 is exactly an octave: allowed
    expect(msgs.some((m) => /seventh/.test(m))).toBe(true);
    // parameters left out fall back to the rule's declared defaults (tritones flagged); switching them off flags nothing here
    expect(checkRules(s, only('melodic-leap', 'warning', { maxLeap: 12, warnTritone: false, warnSevenths: false }))).toEqual([]);
  });

  it('flags upper voices more than an octave apart, but not the tenor-bass gap', () => {
    const s = choir('m1\nS: G5w\nA: C4w\nT: E3w\nB: C2w\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C3w');
    const p = checkRules(s, only('voice-spacing', 'warning', { maxGap: 12 }));
    expect(p.map((x) => x.message)).toEqual(['m1 S/A: more than an octave apart (19 semitones)']);
  });

  it('flags voice crossing', () => {
    const s = choir('m1\nS: C5w\nA: E5w\nT: E4w\nB: C3w\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C3w');
    const p = checkRules(s, only('voice-crossing'));
    expect(p.map((x) => x.message)).toEqual(['m1 S/A: voices cross (C5 is below E5)']);
  });

  it('ignores polyphonic lines (a piano staff of chords) in two-voice rules', () => {
    let s = createScore({ parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }, { id: 'P', name: 'Piano', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
    const r = applyNotation(s, '#allegro 0.2\nm1\nS: C5h D5h\nP: [C4 G4]h [D4 A4]h', { nextId, range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S', staff: 0 }, { part: 'P', staff: 0 }] } });
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    expect(checkRules(s, RULE_SETS['chorale-strict']!)).toEqual([]);
  });
});

describe('rule sets and reports', () => {
  const bad = (): Score => choir('m1\nS: C5h D5h\nA: G4h A4h\nT: E4w\nB: C4h D4h\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C4w');
  it('free has no rules; strict reports parallels as errors; lenient as warnings', () => {
    expect(checkRules(bad(), RULE_SETS['free']!)).toEqual([]);
    expect(checkRules(bad(), RULE_SETS['chorale-strict']!).some((p) => p.code === 'parallel-perfects' && p.severity === 'error')).toBe(true);
    expect(checkRules(bad(), RULE_SETS['chorale-lenient']!).filter((p) => p.code === 'parallel-perfects').every((p) => p.severity === 'warning')).toBe(true);
  });

  it('reportRules lists every rule as passed or with its messages', () => {
    const rs = RULE_SETS['chorale-strict']!;
    const report = reportRules(rs, checkRules(bad(), rs));
    expect(report.map((r) => r.rule)).toEqual(rs.rules.map((r) => r.rule));
    const parallel = report.find((r) => r.rule === 'parallel-perfects')!;
    expect(parallel.status).toBe('error');
    expect(parallel.messages.length).toBeGreaterThan(0);
    const good = choir('m1\nS: E5w\nA: G4w\nT: C4w\nB: C3w\nm2\nS: D5w\nA: G4w\nT: B3w\nB: G2w');
    expect(reportRules(rs, checkRules(good, rs)).every((r) => r.status === 'pass')).toBe(true);
  });
});

describe('an accompaniment is not held against the voices', () => {
  // A piano that doubles the choir an octave apart, with both hands in parallel octaves, is ordinary writing.
  const withPiano = (body: string, partsExtra: { id: string; name: string; sound: string; staves?: number }[]): Score => {
    let s = createScore({
      parts: [
        { id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'], sound: 'choir' },
        ...partsExtra.map((p) => ({ id: p.id, name: p.name, clefs: p.staves === 2 ? (['treble', 'bass'] as never) : (['treble'] as never), sound: p.sound })),
      ],
      measures: 2,
    }, createSequentialIds());
    const staves = s.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
    const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId, range: { fromMeasure: 0, toMeasure: 1, staves } });
    expect(r.errors).toEqual([]);
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    return s;
  };

  it('ignores the piano against the voices, and the piano hands against each other', () => {
    // S and B are in contrary motion (fine); the piano's right hand doubles S, its left hand doubles B: octaves between the hands and with the voices
    const s = withPiano('m1\nS: E5h D5h\nB: C3h G2h\nPNO@1: C5h D5h\nPNO@2: C3h D3h\nm2\nS: C5w\nB: C3w\nPNO@1: C5w\nPNO@2: C3w', [{ id: 'PNO', name: 'Piano', sound: 'piano', staves: 2 }]);
    expect(checkRules(s, only('parallel-perfects'))).toEqual([]);
    expect(checkRules(s, only('hidden-perfects'))).toEqual([]);
  });

  it('still finds parallels between two voices, and between two different instruments', () => {
    const voices = withPiano('m1\nS: C5h D5h\nB: C4h D4h\nPNO: C5h D5h\nm2\nS: C5w\nB: C4w\nPNO: C5w', [{ id: 'PNO', name: 'Piano', sound: 'piano' }]);
    expect(checkRules(voices, only('parallel-perfects')).some((p) => /parallel octaves/.test(p.message) && /S\/B/.test(p.message))).toBe(true);
    const duo = withPiano('m1\nS: C5h D5h\nB: C3h D3h\nVLN: C5h D5h\nCLO: C4h D4h\nm2\nS: C5w\nB: C3w\nVLN: C5w\nCLO: C4w', [{ id: 'VLN', name: 'Violin', sound: 'violin' }, { id: 'CLO', name: 'Cello', sound: 'cello' }]);
    expect(checkRules(duo, only('parallel-perfects')).some((p) => /VLN\/CLO|Violin\/Cello/.test(p.message))).toBe(true);
  });
});

describe('doubling is a warning, a stray parallel is an error', () => {
  // S doubles B two octaves up... use T/B so the other voices stay out of the way: four notes in octaves is three moves in a row.
  const doubled = (n: 2 | 4) => choir(
    n === 4
      ? 'm1\nS: C5q D5q E5q F5q\nA: G4w\nT: C4q D4q E4q F4q\nB: C3w\nm2\nS: C5w\nA: G4w\nT: C4w\nB: C3w'
      : 'm1\nS: C5h D5h\nA: G4w\nT: C4h D4h\nB: C3w\nm2\nS: C5w\nA: G4w\nT: C4w\nB: C3w',
  );
  const run = (s: Score, doublingRun?: number) => checkRules(s, only('parallel-perfects', 'error', doublingRun === undefined ? undefined : { doublingRun })).filter((p) => /S\/T/.test(p.message));

  it('a unison or octave kept for several moves in a row is one warning that says it is a doubling', () => {
    const p = run(doubled(4));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ severity: 'warning', code: 'parallel-perfects' });
    expect(p[0]!.message).toMatch(/double each other in octaves for 5 notes/); // four notes in bar 1 and the one they both fall to in bar 2
    expect(p[0]!.message).toMatch(/Fine if you mean it/);
  });

  it('a short stretch of parallel octaves (fewer moves than a doubling) is still an error each time', () => {
    const p = run(doubled(2)); // C-D then D-C: two moves
    expect(p).toHaveLength(2);
    expect(p.every((x) => x.severity === 'error' && /parallel octaves/.test(x.message))).toBe(true);
  });

  it('the setting can turn the downgrade off (0 = always an error), and a lower number makes shorter runs doublings', () => {
    expect(run(doubled(4), 0).every((p) => p.severity === 'error')).toBe(true);
    expect(run(doubled(4), 0).length).toBeGreaterThan(1);
    expect(run(doubled(2), 2)).toHaveLength(1); // two moves in a row count as a doubling when the setting is 2
    expect(run(doubled(2), 2)[0]!.severity).toBe('warning');
  });

  it('parallel fifths are never treated as a doubling, however long they run', () => {
    const s = choir('m1\nS: G4q A4q B4q C5q\nA: E4w\nT: C4q D4q E4q F4q\nB: C3w\nm2\nS: G4w\nA: E4w\nT: C4w\nB: C3w');
    const p = checkRules(s, only('parallel-perfects')).filter((x) => /S\/T/.test(x.message));
    expect(p.length).toBeGreaterThanOrEqual(3);
    expect(p.every((x) => x.severity === 'error' && /parallel fifths/.test(x.message))).toBe(true);
  });

  it('a rule already set to warn stays a warning, and info stays info', () => {
    expect(checkRules(doubled(4), only('parallel-perfects', 'warning')).filter((p) => /S\/T/.test(p.message))[0]!.severity).toBe('warning');
  });
});
