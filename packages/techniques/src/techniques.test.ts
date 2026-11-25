import { describe, expect, it } from 'vitest';
import { LIBRARY, constraintsOf, learningPath, renderForPrompt, selectTechniques, techniqueFitsStyle, techniqueLevel, validateLibrary, validateTechnique } from './index';
import type { Technique } from './index';

const clone = (t: Technique): Technique => JSON.parse(JSON.stringify(t)) as Technique;
const base = (): Technique => clone(LIBRARY.find((t) => t.id === 'melody.passing-tones')!);

describe('the seed library', () => {
  it('is valid: IDs, sources and licences, prerequisites, rules, and every example parses', () => {
    expect(validateLibrary(LIBRARY)).toEqual([]);
    expect(LIBRARY.length).toBeGreaterThanOrEqual(10);
  });
  it('is honest about its status: every seed entry is a draft with no reviews, and cites only our own writing as content', () => {
    for (const t of LIBRARY) {
      expect(t.status).toBe('draft');
      expect(t.reviews).toEqual([]);
      expect(t.sources.every((s) => s.use === 'reference' || s.licence === 'original')).toBe(true);
    }
  });
  it('has level and prerequisite metadata for the planned learning paths', () => {
    expect(LIBRARY.every((t) => t.levels.length > 0)).toBe(true);
    const path = learningPath(LIBRARY, 'suspension.4-3').map((t) => t.id);
    expect(path.at(-1)).toBe('suspension.4-3');
    expect(path.indexOf('voice-leading.avoid-parallel-perfects')).toBeLessThan(path.indexOf('harmony.cadence.authentic'));
    expect(new Set(path).size).toBe(path.length);
  });
});

describe('validateTechnique', () => {
  it('accepts a good entry and reports each kind of mistake clearly', () => {
    expect(validateTechnique(base())).toEqual([]);
    const bad = base();
    bad.id = 'Bad ID';
    bad.category = 'nonsense' as never;
    bad.howToApply = [];
    bad.constraints = [{ rule: 'not-a-rule' }];
    bad.examples = [{ title: 'x', kind: 'good', notation: 'S: H4q', commentary: 'c' }];
    bad.createdAt = 'yesterday';
    const errors = validateTechnique(bad);
    expect(errors.join('\n')).toMatch(/must be lower-case/);
    expect(errors.join('\n')).toMatch(/category 'nonsense'/);
    expect(errors.join('\n')).toMatch(/howToApply needs at least one step/);
    expect(errors.join('\n')).toMatch(/unknown rule 'not-a-rule'/);
    expect(errors.join('\n')).toMatch(/example 1 does not parse/);
    expect(errors.join('\n')).toMatch(/ISO dates/);
  });

  it('refuses content from a licence we cannot use commercially, but allows citing it as a reference', () => {
    const t = base();
    t.sources = [{ kind: 'textbook', citation: 'Some NC textbook', licence: 'cc-by-nc-sa-4.0', use: 'content' }];
    expect(validateTechnique(t).join('\n')).toMatch(/not one we can use commercially/);
    t.sources = [{ kind: 'textbook', citation: 'Some NC textbook', licence: 'cc-by-nc-sa-4.0', use: 'reference' }, ...base().sources];
    expect(validateTechnique(t)).toEqual([]);
    t.sources = [];
    expect(validateTechnique(t).join('\n')).toMatch(/at least one source/);
  });

  it('gates "reviewed" and "approved" on real reviews', () => {
    const t = base();
    t.status = 'reviewed';
    expect(validateTechnique(t).join('\n')).toMatch(/needs at least one review/);
    t.reviews = [{ reviewer: 'A. Teacher', qualification: 'Music theory lecturer', date: '2026-12-01', verdict: 'changes', comment: 'Add a second example.' }];
    expect(validateTechnique(t)).toEqual([]);
    t.status = 'approved';
    expect(validateTechnique(t).join('\n')).toMatch(/needs a review with verdict "approve"/);
    t.reviews[0]!.verdict = 'approve';
    expect(validateTechnique(t)).toEqual([]);
    t.sources = [{ ...t.sources[0]!, licence: 'unknown' }];
    expect(validateTechnique(t).join('\n')).toMatch(/still "unknown"/);
  });
});

describe('validateLibrary', () => {
  it('catches duplicate ids, dangling references and prerequisite cycles', () => {
    const a = base();
    const b = { ...clone(a), id: 'melody.b' };
    expect(validateLibrary([a, a]).join('\n')).toMatch(/id is used by 2 techniques/);
    expect(validateLibrary([{ ...a, prerequisites: ['nope'] }]).join('\n')).toMatch(/prerequisite 'nope' does not exist/);
    expect(validateLibrary([{ ...a, related: ['nope'] }]).join('\n')).toMatch(/related technique 'nope' does not exist/);
    const cyc = validateLibrary([{ ...a, prerequisites: ['melody.b'] }, { ...b, prerequisites: [a.id] }]);
    expect(cyc.join('\n')).toMatch(/prerequisite cycle/);
    expect(validateLibrary([{ ...a, prerequisites: [a.id] }]).join('\n')).toMatch(/own prerequisite/);
  });
});

describe('retrieval', () => {
  it('finds the right technique for natural requests', () => {
    expect(selectTechniques(LIBRARY, { text: 'add a suspension before the cadence' })[0]!.technique.id).toBe('suspension.4-3');
    expect(selectTechniques(LIBRARY, { text: 'fix the parallel fifths between alto and bass' })[0]!.technique.id).toBe('voice-leading.avoid-parallel-perfects');
    expect(selectTechniques(LIBRARY, { text: 'make the ending less predictable, a surprise' })[0]!.technique.id).toBe('harmony.cadence.deceptive');
    // two entries are good answers to this request (the pattern itself, other piano figuration, and writing for voice with piano)
    expect(selectTechniques(LIBRARY, { text: 'piano accompaniment pattern' }, 8).map((r) => r.technique.id)).toContain('accompaniment.alberti-bass');
    expect(selectTechniques(LIBRARY, { text: 'smooth the melody, the leap is awkward' })[0]!.technique.id).toBe('melody.stepwise-contour');
  });
  it('returns nothing for an unrelated request, honours limits, categories and drafts', () => {
    expect(selectTechniques(LIBRARY, { text: 'xylophone quokka' })).toEqual([]);
    expect(selectTechniques(LIBRARY, { text: 'melody', category: 'melody' }, 2)).toHaveLength(2);
    const harmonyOnly = selectTechniques(LIBRARY, { text: 'cadence', category: 'harmony' }, 10);
    expect(harmonyOnly.length).toBeGreaterThan(0);
    expect(harmonyOnly.every((r) => r.technique.category === 'harmony')).toBe(true);
    expect(selectTechniques(LIBRARY, { text: 'cadence', category: 'melody' }, 10).every((r) => r.technique.category === 'melody')).toBe(true);
    expect(selectTechniques(LIBRARY, { text: 'cadence', includeDrafts: false })).toEqual([]);
    expect(selectTechniques(LIBRARY, { tags: ['cadence'] }).length).toBeGreaterThan(0);
    expect(selectTechniques(LIBRARY, { text: 'cadence', level: { curriculum: 'allegroscore', level: 'advanced' } }, 20).every((r) => r.technique.levels.some((l) => l.level === 'advanced'))).toBe(true);
    expect(selectTechniques(LIBRARY, { text: 'cadence', level: { curriculum: 'allegroscore', level: 'no-such-level' } })).toEqual([]);
  });
  it('renders compact prompt text with the id, version and how-to, and merges constraints with the strictest severity', () => {
    const t = LIBRARY.find((x) => x.id === 'suspension.4-3')!;
    const text = renderForPrompt(t);
    expect(text).toContain('[suspension.4-3@1]');
    expect(text).toContain('How: 1.');
    expect(text.length).toBeLessThan(1500);
    const merged = constraintsOf(LIBRARY.filter((x) => ['voice-leading.avoid-parallel-perfects', 'voice-leading.spacing-and-range'].includes(x.id)));
    expect(merged.find((c) => c.rule === 'parallel-perfects')!.severity).toBe('error');
    expect(merged.map((c) => c.rule).sort()).toEqual(['hidden-perfects', 'parallel-perfects', 'voice-crossing', 'voice-range', 'voice-spacing']);
  });
});

describe('style and trust in retrieval', () => {
  it('matches techniques through the style hierarchy, and can exclude ones that do not fit', () => {
    const cadence = LIBRARY.find((t) => t.id === 'harmony.cadence.authentic')!;
    expect(techniqueFitsStyle(cadence, 'baroque')).toBe(true); // common-practice is a parent of baroque
    expect(techniqueFitsStyle(cadence, 'jazz')).toBe(false);
    const species = LIBRARY.find((t) => t.id === 'counterpoint.first-species')!;
    expect(techniqueFitsStyle(species, 'renaissance')).toBe(true);
    expect(selectTechniques(LIBRARY, { text: 'cadence', style: 'jazz', strictStyle: true }, 20).every((r) => techniqueFitsStyle(r.technique, 'jazz'))).toBe(true);
    expect(selectTechniques(LIBRARY, { text: 'cadence', style: 'baroque', strictStyle: true }).length).toBeGreaterThan(0);
    // without strictStyle a fit only ranks higher
    expect(selectTechniques(LIBRARY, { text: 'cadence', style: 'jazz' }).length).toBeGreaterThan(0);
  });
  it('techniques have a certainty level on the same scale as rules, and a threshold can filter on it', () => {
    // drafts from our own writing are level 1; one that cites an outside source (not just 'original') is level 2
    expect(LIBRARY.every((t) => techniqueLevel(t) === (t.sources.some((x) => x.kind !== 'original') ? 2 : 1))).toBe(true);
    expect(LIBRARY.filter((t) => techniqueLevel(t) === 2).map((t) => t.id)).toContain('galant.romanesca');
    expect(selectTechniques(LIBRARY, { text: 'cadence', minLevel: 3 })).toEqual([]);
    expect(selectTechniques(LIBRARY, { text: 'cadence', minLevel: 1 }).length).toBeGreaterThan(0);
    const reviewed = { ...LIBRARY[0]!, reviews: [{ reviewer: 'R', qualification: 'Lecturer', date: '2027-01-01', verdict: 'approve' as const, comment: 'ok' }] };
    expect(techniqueLevel(reviewed)).toBe(4);
  });
});
