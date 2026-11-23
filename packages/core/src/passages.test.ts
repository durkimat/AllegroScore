import { describe, expect, it } from 'vitest';
import {
  RULE_SETS, DEFAULT_RULE_SETTINGS, ScoreDocument, applyCommand, applyNotation, checkScoreRules, createScore, createScoreFromTemplate, createSequentialIds, deleteBarsAt, describeSegmentsForPrompt,
  findPassageFor, insertBarsAt, journalToMarkdown, newPassage, parseMusicXml, passageToMarkdown, pinnedTechniques, reportSegments, resolvePassage, styleAt, styleSegments, writeMusicXml,
} from './index';
import type { Command, Passage, Score } from './index';

const nextId = createSequentialIds(100);
const NOW = '2026-11-23T10:00:00.000Z';
const satb = (bars = 6): Score => createScoreFromTemplate('satb', { bars, title: 'Test piece' }, createSequentialIds());
const staves = (s: Score) => s.parts.map((p) => ({ part: p.id, staff: 0 }));
const mark = (s: Score, from: number, to: number, opts: { style?: string; staves?: { part: string; staff: number }[]; id?: string; at?: string } = {}): Score => {
  const p = newPassage(s, opts.id ?? nextId('passage'), { fromMeasure: from, toMeasure: to, staves: opts.staves ?? staves(s) }, opts.at ?? NOW);
  return applyCommand(s, { type: 'addPassage', passage: opts.style ? { ...p, style: opts.style } : p });
};

describe('which style is in force', () => {
  it('follows the score unless a passage sets its own; the narrowest passage wins; staff-limited passages only apply to their staves', () => {
    let s = applyCommand(satb(), { type: 'setStyle', style: 'classical' });
    s = mark(s, 2, 4, { style: 'baroque', id: 'wide' });
    s = mark(s, 3, 3, { style: 'jazz', id: 'narrow' });
    s = mark(s, 0, 5, { style: 'romantic', id: 'soprano-only', staves: [{ part: 'S', staff: 0 }] });
    expect(styleAt(s, 0).style).toBe('classical');
    expect(styleAt(s, 0, [{ part: 'S', staff: 0 }])).toMatchObject({ style: 'romantic' });
    expect(styleAt(s, 0, [{ part: 'B', staff: 0 }]).style).toBe('classical');
    expect(styleAt(s, 2, [{ part: 'B', staff: 0 }]).style).toBe('baroque');
    expect(styleAt(s, 3, [{ part: 'B', staff: 0 }])).toMatchObject({ style: 'jazz' });
    expect(styleAt(s, 3, [{ part: 'B', staff: 0 }]).passage?.id).toBe('narrow');
    expect(styleAt(s, 5, [{ part: 'B', staff: 0 }]).style).toBe('classical');
  });

  it('defaults to common practice, and a passage without a style does not change anything', () => {
    let s = satb();
    expect(styleAt(s, 1).style).toBe('common-practice');
    s = mark(s, 1, 2);
    expect(styleAt(s, 1).style).toBe('common-practice');
  });

  it('splits a range into stretches of one style', () => {
    let s = mark(satb(), 2, 3, { style: 'jazz' });
    const segs = styleSegments(s, { fromMeasure: 0, toMeasure: 5 });
    expect(segs.map((x) => [x.fromMeasure, x.toMeasure, x.style])).toEqual([[0, 1, 'common-practice'], [2, 3, 'jazz'], [4, 5, 'common-practice']]);
    expect(styleSegments(s, { fromMeasure: 2, toMeasure: 3 })).toHaveLength(1);
    s = applyCommand(s, { type: 'setStyle', style: 'jazz' });
    expect(styleSegments(s, { fromMeasure: 0, toMeasure: 5 })).toHaveLength(1);
  });
});

describe('passage commands and undo', () => {
  it('adds, updates, logs decisions and removes; style and bad references are validated', () => {
    let s = mark(satb(), 1, 2, { id: 'p1' });
    s = applyCommand(s, { type: 'updatePassage', passageId: 'p1', at: NOW, patch: { title: 'Bridge', style: 'baroque', notes: '**keep** the bass', status: 'decided', techniques: ['a', 'a', 'b'] } });
    expect(s.passages![0]).toMatchObject({ title: 'Bridge', style: 'baroque', notes: '**keep** the bass', status: 'decided', techniques: ['a', 'b'] });
    s = applyCommand(s, { type: 'updatePassage', passageId: 'p1', at: NOW, patch: { style: null } });
    expect(s.passages![0]!.style).toBeUndefined();
    s = applyCommand(s, { type: 'addDecision', passageId: 'p1', at: NOW, decision: { id: 'd1', at: NOW, kind: 'note', summary: 'Chose to keep it' } });
    expect(s.passages![0]!.decisions).toHaveLength(1);
    expect(() => applyCommand(s, { type: 'updatePassage', passageId: 'p1', at: NOW, patch: { style: 'polka' } })).toThrow(/Unknown style/);
    expect(() => applyCommand(s, { type: 'updatePassage', passageId: 'nope', at: NOW, patch: {} })).toThrow(/Unknown passage/);
    expect(() => applyCommand(s, { type: 'addPassage', passage: { ...s.passages![0]! } })).toThrow(/already exists/);
    expect(() => applyCommand(s, { type: 'addPassage', passage: { ...s.passages![0]!, id: 'p2', range: { fromMeasureId: 'nope', toMeasureId: 'nope' } } })).toThrow(/Unknown measure/);
    s = applyCommand(s, { type: 'removePassage', passageId: 'p1' });
    expect(s.passages).toBeUndefined();
  });

  it('notes and decisions are not part of undo: undoing music never erases them', () => {
    const doc = new ScoreDocument(satb());
    const bar = doc.score.measures[0]!.id;
    const note: Command = { type: 'insertEvent', measureId: bar, voice: { part: 'S', staff: 0, voice: 1 }, event: { id: 'n1', duration: { base: 'whole', dots: 0 }, pitches: [{ step: 'C', alter: 0, octave: 5 }], tieToNext: false, lyrics: {} } };
    doc.execute(note);
    doc.execute({ type: 'addPassage', passage: newPassage(doc.score, 'p1', { fromMeasure: 0, toMeasure: 0, staves: staves(doc.score) }, NOW) });
    doc.execute({ type: 'addDecision', passageId: 'p1', at: NOW, decision: { id: 'd1', at: NOW, kind: 'note', summary: 'kept' } });
    expect(doc.undoLabel).toBe('insertEvent'); // the passage commands left no undo steps
    expect(doc.undo()).toBe(true);
    expect(doc.score.measures[0]!.voices['S:0:1']).toBeUndefined(); // the note is gone
    expect(doc.score.passages![0]!.decisions).toHaveLength(1);      // the log is not
    expect(doc.redo()).toBe(true);
    expect(doc.score.passages![0]!.decisions).toHaveLength(1);
    expect(doc.score.measures[0]!.voices['S:0:1']).toHaveLength(1);
  });
});

describe('anchoring to bars', () => {
  it('survives inserting bars before it, and shrinks or orphans when its bars are deleted', () => {
    let s = mark(satb(), 2, 3, { id: 'p1' });
    s = applyCommand(s, insertBarsAt(s, 0, 2, nextId));
    expect(resolvePassage(s, s.passages![0]!)).toEqual({ fromMeasure: 4, toMeasure: 5 });
    s = applyCommand(s, deleteBarsAt(s, 5, 5));
    expect(resolvePassage(s, s.passages![0]!)).toEqual({ fromMeasure: 4, toMeasure: 4 }); // one anchor left: it follows that bar
    s = applyCommand(s, deleteBarsAt(s, 4, 4));
    expect(resolvePassage(s, s.passages![0]!)).toBeUndefined(); // orphaned, but the notes are kept
    expect(s.passages).toHaveLength(1);
    expect(styleAt(s, 0).style).toBe('common-practice');
  });

  it('finds the passage for an exact selection', () => {
    const s = mark(satb(), 1, 2, { staves: [{ part: 'S', staff: 0 }], id: 'p1' });
    expect(findPassageFor(s, { fromMeasure: 1, toMeasure: 2, staves: [{ part: 'S', staff: 0 }] })?.id).toBe('p1');
    expect(findPassageFor(s, { fromMeasure: 1, toMeasure: 3, staves: [{ part: 'S', staff: 0 }] })).toBeUndefined();
    expect(findPassageFor(s, { fromMeasure: 1, toMeasure: 2, staves: staves(s) })).toBeUndefined();
  });
  it('lists techniques pinned for a range, most specific first', () => {
    let s = mark(satb(), 0, 5, { id: 'wide' });
    s = mark(s, 2, 2, { id: 'narrow' });
    s = applyCommand(s, { type: 'updatePassage', passageId: 'wide', at: NOW, patch: { techniques: ['x', 'y'] } });
    s = applyCommand(s, { type: 'updatePassage', passageId: 'narrow', at: NOW, patch: { techniques: ['y', 'z'] } });
    expect(pinnedTechniques(s, { fromMeasure: 2, toMeasure: 2 })).toEqual(['y', 'z', 'x']);
    expect(pinnedTechniques(s, { fromMeasure: 0, toMeasure: 1 })).toEqual(['x', 'y']);
  });
});

describe('persistence', () => {
  it('passages (notes, decisions, music snapshots) round-trip through MusicXML, and damage is reported rather than crashing', () => {
    let s = mark(satb(), 1, 2, { id: 'p1', style: 'baroque' });
    s = applyCommand(s, { type: 'updatePassage', passageId: 'p1', at: NOW, patch: { notes: 'Quotes "and" <angle> & ampersands\nsecond line' } });
    s = applyCommand(s, { type: 'addDecision', passageId: 'p1', at: NOW, decision: { id: 'd1', at: NOW, kind: 'accepted', summary: 'Accepted B', after: '#allegro 0.2\nm2\nS: C5w', checks: [{ rule: 'parallel-perfects', name: 'x', status: 'pass', messages: [] }] } });
    const xml = writeMusicXml(s, { extended: true });
    const back = parseMusicXml(xml, createSequentialIds(900));
    expect(back.warnings).toEqual([]);
    expect(back.score.passages).toEqual(s.passages);
    expect(writeMusicXml(back.score, { extended: true })).toBe(xml);
    const broken = xml.replace(/(<miscellaneous-field name="allegroscore-passages">)[\s\S]*?(<\/miscellaneous-field>)/, '$1{not json$2');
    const r = parseMusicXml(broken, createSequentialIds(900));
    expect(r.score.passages).toBeUndefined();
    expect(r.warnings.map((w) => w.code)).toEqual(['passages-dropped']);
    const wrongBars = xml.replace(/&quot;fromMeasureId&quot;:&quot;[^&]+&quot;/, '&quot;fromMeasureId&quot;:&quot;gone&quot;');
    expect(parseMusicXml(wrongBars, createSequentialIds(900)).warnings.map((w) => w.code)).toEqual(['passages-dropped']);
  });
});

describe('clean export', () => {
  it('leaves out style, passages and IDs, but keeps the music; the extended file keeps everything', () => {
    let s = applyCommand(mark(satb(), 1, 2, { id: 'p1' }), { type: 'setStyle', style: 'baroque' });
    s = applyCommand(s, { type: 'addDecision', passageId: 'p1', at: NOW, decision: { id: 'd1', at: NOW, kind: 'note', summary: 'private reasoning' } });
    const clean = writeMusicXml(s, { ids: false });
    expect(clean).not.toMatch(/allegroscore|private reasoning|baroque/);
    expect(clean).not.toMatch(/<(note|measure)\b[^>]* id=/);
    expect(clean).toContain('<part id=');
    const back = parseMusicXml(clean, createSequentialIds(900));
    expect(back.warnings).toEqual([]);
    expect(back.score.passages).toBeUndefined();
    expect(back.score.measures).toHaveLength(s.measures.length);
    const full = writeMusicXml(s, { extended: true });
    expect(full).toContain('allegroscore-passages');
    expect(full.length).toBeGreaterThan(clean.length);
    expect(writeMusicXml(s)).not.toContain('allegroscore'); // plain by default (the renderer relies on this)
    expect(writeMusicXml(s)).toMatch(/<measure [^>]* id=/);
  });
});

describe('checks that change with the style inside one piece', () => {
  /** Parallel fifths between A and B, in bars 1-2 (baroque) and again in bars 5-6 (jazz). */
  function twoStyles(): Score {
    const s = mark(mark(satb(6), 0, 1, { style: 'baroque' }), 4, 5, { style: 'jazz' });
    const text = ['m1\nS: C5h D5h\nA: G4h A4h\nT: E4w\nB: C4h D4h', 'm2\nS: C5w\nA: G4w\nT: E4w\nB: C4w', 'm5\nS: C5h D5h\nA: G4h A4h\nT: E4w\nB: C4h D4h', 'm6\nS: C5w\nA: G4w\nT: E4w\nB: C4w'].join('\n');
    const r = applyNotation(s, `#allegro 0.2\n${text}`, { nextId, range: { fromMeasure: 0, toMeasure: 5, staves: staves(s) } });
    expect(r.errors).toEqual([]);
    return applyCommand(s, { type: 'batch', commands: r.commands });
  }

  it('each stretch is checked under its own style: parallel fifths are an error in the baroque bars and ignored in the jazz bars', () => {
    const s = twoStyles();
    const check = checkScoreRules(s, { fromMeasure: 0, toMeasure: 5 }, DEFAULT_RULE_SETTINGS);
    expect(check.segments.map((x) => [x.fromMeasure, x.toMeasure, x.style])).toEqual([[0, 1, 'baroque'], [2, 3, 'common-practice'], [4, 5, 'jazz']]);
    const parallel = check.problems.filter((p) => p.code === 'parallel-perfects');
    expect(parallel.length).toBeGreaterThan(0);
    expect(parallel.every((p) => p.measureNumber <= 2 && p.severity === 'error')).toBe(true);
    expect(check.problems.filter((p) => p.measureNumber >= 5 && p.code === 'parallel-perfects')).toEqual([]);
  });

  it('the merged report keeps one line per rule and the prompt text names the stretches', () => {
    const s = twoStyles();
    const check = checkScoreRules(s, { fromMeasure: 0, toMeasure: 5 }, DEFAULT_RULE_SETTINGS);
    const report = reportSegments(check.segments, check.problems);
    expect(new Set(report.map((r) => r.rule)).size).toBe(report.length);
    expect(report.find((r) => r.rule === 'parallel-perfects')).toMatchObject({ status: 'error', strength: 'rule' });
    const text = describeSegmentsForPrompt(check.segments).join('\n');
    expect(text).toContain('The style changes within this selection');
    expect(text).toMatch(/bars 1-2 are Baroque/);
    expect(text).toMatch(/bars 5-6 are Jazz/);
    expect(describeSegmentsForPrompt(checkScoreRules(s, { fromMeasure: 0, toMeasure: 1 }, DEFAULT_RULE_SETTINGS).segments)[0]).toBe('Style: Baroque.');
  });

  it('a selection that stays inside one passage uses that passage style only', () => {
    const s = twoStyles();
    const c = checkScoreRules(s, { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'A', staff: 0 }] }, DEFAULT_RULE_SETTINGS);
    expect(c.segments).toHaveLength(1);
    expect(c.segments[0]!.style).toBe('jazz');
    expect(c.problems.filter((p) => p.code === 'parallel-perfects')).toEqual([]);
    expect(RULE_SETS['free']!.rules).toEqual([]);
  });
});

describe('Markdown records', () => {
  const ctx = { technique: (id: string) => (id === 'suspension.4-3' ? { name: '4-3 suspension', version: 1, status: 'draft', level: 1 } : undefined), levelName: (n: number) => ['Experimental', 'Recognised theory (draft)', 'Documented', 'Reviewed', 'Approved'][n]! };

  function sample(): { s: Score; p: Passage } {
    let s = satb(4);
    const r = applyNotation(s, '#allegro 0.2\nm2\nS: E5h D5h\nA: G4w\nT: C4w\nB: C3w', { nextId, range: { fromMeasure: 1, toMeasure: 1, staves: staves(s) } });
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    s = mark(s, 1, 2, { id: 'p1', style: 'baroque' });
    s = applyCommand(s, { type: 'updatePassage', passageId: 'p1', at: NOW, patch: { title: 'Cadence into bar 3', notes: 'Wanted a **surprise** here, but not too sweet.', techniques: ['suspension.4-3', 'made.up'], status: 'decided' } });
    s = applyCommand(s, { type: 'addDecision', passageId: 'p1', at: '2026-11-23T10:05:00.000Z', decision: {
      id: 'd1', at: '2026-11-23T10:05:00.000Z', kind: 'accepted', summary: 'Accepted B: Suspension (4-3)', request: 'Rework this', chosen: 'B', reason: 'Keeps the line stepwise.', style: 'baroque',
      options: [{ id: 'A', title: 'Passing notes', techniques: [{ id: 'melody.passing-tones', version: 1 }] }, { id: 'B', title: 'Suspension (4-3)', techniques: [{ id: 'suspension.4-3', version: 1 }] }],
      techniques: [{ id: 'suspension.4-3', version: 1, name: '4-3 suspension', status: 'draft', level: 1 }],
      checks: [{ rule: 'parallel-perfects', name: 'Parallel fifths and octaves', status: 'pass', level: 1, strength: 'rule', messages: [] }, { rule: 'melodic-leap', name: 'Awkward leaps', status: 'warning', level: 1, strength: 'guideline', messages: ['m2 S: a tritone'] }],
      before: '#allegro 0.2\nm2\nS: G5h C5h', after: '#allegro 0.2\nm2\nS: E5h D5h',
    } });
    return { s, p: s.passages![0]! };
  }

  it('contains everything needed to pick the passage up again', () => {
    const { s, p } = sample();
    const md = passageToMarkdown(s, p, ctx);
    for (const expected of [
      '# Cadence into bar 3', '**Where:** bars 2–3', '**Status:** decided', 'Baroque (set for this passage)', 'Test piece',
      '`suspension.4-3` — 4-3 suspension (v1, draft, Recognised theory (draft))', '`made.up` — (not found in the library)',
      'Wanted a **surprise** here', '## Decisions', '— Accepted B: Suspension (4-3)', '**Asked:** Rework this', '**← chosen**', '**Why:** Keeps the line stepwise.',
      '`suspension.4-3@1`', '✓ Parallel fifths and octaves (rule, Recognised theory (draft))', '⚠ Awkward leaps', 'a tritone', 'Before:', 'After:', '```allegro', '## The music now', 'S: E5h D5h',
      `\`${p.range.fromMeasureId}\``,
    ]) expect(md, expected).toContain(expected);
    expect(md.indexOf('Before:')).toBeLessThan(md.indexOf('After:'));
  });

  it('a whole-piece journal indexes the passages in score order with demoted headings', () => {
    let { s } = sample();
    s = mark(s, 0, 0, { id: 'early' });
    const md = journalToMarkdown(s, ctx);
    expect(md).toContain('# Composition journal: Test piece');
    expect(md.indexOf('| bar 1')).toBeLessThan(md.indexOf('| Cadence'));
    expect(md).toMatch(/^## Cadence into bar 3$/m);
    expect(md).toMatch(/^### Decisions$/m);
    expect(md).toMatch(/\| Cadence into bar 3 \| 2–3 \| Baroque \| decided \| 1 \|/);
  });

  it('copes with passages whose bars were deleted', () => {
    const { s } = sample();
    const gone = applyCommand(applyCommand(s, deleteBarsAt(s, 1, 2)), { type: 'updatePassage', passageId: 'p1', at: NOW, patch: {} });
    const md = passageToMarkdown(gone, gone.passages![0]!, ctx);
    expect(md).toContain('(anchor bars deleted)');
    expect(md).not.toContain('## The music now');
  });
});

void createScore;
