import { analyse, analysisToPrompt, melodyProfile, rhythmFacts, soundOf, suggestStyles, textureNotes } from '@allegroscore/core';
import type { ProposalRange, Score } from '@allegroscore/core';
import { selectTechniques } from '@allegroscore/techniques';
import type { Technique } from '@allegroscore/techniques';

/**
 * Prof as a brief builder. A vague request ("make this more interesting") gives a model little to aim at; a brief says what the composer wants in musical
 * terms, which techniques to use and how, how the parts should differ, which rules are guidance and what the engine found in the music. The levels add one
 * layer at a time so a benchmark can show which layer matters.
 *
 *  1 intent and techniques     2 + a rhythm and texture plan     3 + the rules as guidance     4 + what the engine found in the score
 */
export type BriefLevel = 1 | 2 | 3 | 4;

/** Techniques that most often make a plain texture more interesting; used when nothing more specific was chosen. */
export const DEFAULT_BRIEF_TECHNIQUES = [
  'rhythm.layering', 'rhythm.single-voice-decoration', 'texture.cumulative-entry', 'texture.imitation', 'rhythm.acceleration', 'melody.contour-and-climax', 'texture.change-of-texture',
];

export interface BriefInput {
  request: string;
  score: Score;
  range: ProposalRange;
  library: Technique[];
  /** Technique IDs to describe; default DEFAULT_BRIEF_TECHNIQUES. */
  techniques?: string[];
}

const RULE_GUIDANCE = [
  'Voice-leading guidance (the engine will check it afterwards, so write freely, but prefer these):',
  '- Avoid parallel fifths and octaves between independent lines. A deliberate unison or octave doubling kept for a whole phrase is fine and is only a warning.',
  '- Keep each part in a singable range and avoid leaps larger than a sixth except the octave; keep the parts in order (no crossing) and the upper three voices within an octave of each other where you can.',
  '- Resolve a leading tone upward and a suspension downward by step. Treat non-chord notes as passing, neighbour or suspended notes.',
  '- Every bar of every part must add up exactly to the time signature.',
];

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);

function techniqueLines(input: BriefInput): string[] {
  const out: string[] = ['Techniques to use (pick several and apply each with intent; name them in your explanation):'];
  for (const id of input.techniques ?? DEFAULT_BRIEF_TECHNIQUES) {
    const t = input.library.find((x) => x.id === id);
    if (!t) continue;
    out.push(`- ${t.name} (${t.id}): ${clip(t.summary, 160)} How: ${t.howToApply.slice(0, 3).map((s) => clip(s, 110)).join(' ')}`);
  }
  return out;
}

/** A bar-by-bar plan of who leads, who decorates, who sustains and who rests, so the parts do different things. Built from the part list and bar count only. */
export function texturePlan(score: Score, range: ProposalRange): string[] {
  const partsOf = (ids: string[]) => ids.map((id) => score.parts.find((p) => p.id === id)?.name ?? id);
  const used = [...new Set(range.staves.map((s) => s.part))];
  const sung = used.filter((id) => { const p = score.parts.find((x) => x.id === id); return p ? soundOf(p) !== 'piano' : false; });
  const piano = used.filter((id) => !sung.includes(id));
  const n = range.toMeasure - range.fromMeasure + 1;
  const bar = (i: number) => range.fromMeasure + i + 1;
  const span = (a: number, b: number) => (b <= a ? `Bar ${bar(a)}` : `Bars ${bar(a)}-${bar(b)}`);
  const third = (k: number) => Math.max(1, Math.round((n * k) / 4));
  const lines: string[] = ['Rhythm and texture plan (so the parts do different things instead of all moving together):'];
  if (sung.length === 0) return [];
  const bottomUp = [...sung].reverse();
  const half = Math.ceil(sung.length / 2);
  lines.push(`- ${span(0, third(1) - 1)}: bring the voices in one after another, ${partsOf(bottomUp.slice(0, 2)).join(' and ')} first, then the rest, each entering on a different beat. The piano ${piano.length ? 'supports with a steady figure' : 'is not used'}.`);
  const decorate = sung.slice(0, Math.max(1, Math.floor(sung.length / 4)));
  lines.push(`- ${span(third(1), third(3) - 1)}: one or two parts at a time carry the quick notes (${partsOf(decorate).join(', ')} first, then another pair), the others sustain or move at half the speed, and at least one part rests in each bar. Pass the activity on at each phrase.`);
  lines.push(`- ${span(third(3), Math.max(third(3), n - 2))}: let the note values shorten toward the high point (a rising line, more parts joining, louder), the lead part reaching the highest note near the end of this stretch.`);
  lines.push(`- Bar ${bar(n - 1)}: settle into a clear cadence with long notes in every part.`);
  lines.push(`- Roles: no more than ${Math.max(2, half)} of the ${sung.length} voices at the fastest note value at once; keep at least two voices on long notes in every bar except the climax.`);
  return lines;
}

/** What the engine found in the music (measured rhythm figures are exact; chord labels can be wrong and say so). */
export function scoreFacts(score: Score, range: ProposalRange): string[] {
  const names = (id: string) => score.parts.find((p) => p.id === id)?.name ?? id;
  const lines = analysisToPrompt(analyse(score, { fromMeasure: range.fromMeasure, toMeasure: range.toMeasure, staves: range.staves }), names).slice(0, 8);
  const f = rhythmFacts(score, { fromMeasure: range.fromMeasure, toMeasure: range.toMeasure });
  lines.push(`Rhythm, as measured by the engine: in ${Math.round(f.lockstep * 100)}% of the moments where three or more parts sound they all start a note together (100% would be block chords); ${Math.round(f.longShare * 100)}% of the notes are half notes or longer; the parts' activity differs by ${f.spread.toFixed(2)} (0 means every part is equally busy). Per part, number of notes: ${f.perPart.map((p) => `${names(p.part)} ${p.attacks}`).join(', ')}.`);
  return lines;
}

/** The brief to put in front of the composer's request. Level 1 is the lightest, level 4 the fullest. */
export function composeBrief(level: BriefLevel, input: BriefInput): string {
  const parts: string[] = [
    `WHAT THE COMPOSER WANTS: ${input.request}`,
    'In musical terms: contrast and independence between the parts, a shape that builds to a high point, decoration placed with intent (not on every note), variety of rhythm and texture from bar to bar, and warm, singable lines.',
    '',
    ...techniqueLines(input),
  ];
  if (level >= 2) parts.push('', ...texturePlan(input.score, input.range));
  if (level >= 3) parts.push('', ...RULE_GUIDANCE);
  if (level >= 4) parts.push('', ...scoreFacts(input.score, input.range));
  return parts.join('\n');
}

/** The message that asks a model to write the brief itself (the auto brief): the request, the engine's facts and a catalogue of techniques to choose from. */
export function briefRequestMessage(input: Omit<BriefInput, 'techniques'>): { system: string; user: string } {
  const catalogue = input.library.map((t) => `${t.id}: ${clip(t.summary, 110)}`).join('\n');
  return {
    system: 'You are Prof, a professor of music. You are writing a brief for another model that will write the notes. You do not write notes. Be concrete and brief.',
    user: [
      `The composer asked: ${input.request}`,
      '',
      ...scoreFacts(input.score, input.range),
      '',
      ...texturePlan(input.score, input.range).slice(0, 1).map(() => `The score has ${new Set(input.range.staves.map((s) => s.part)).size} parts over ${input.range.toMeasure - input.range.fromMeasure + 1} bars.`),
      '',
      'Technique catalogue (id: what it is):',
      catalogue,
      '',
      'Write the brief in plain text, at most 350 words, with these parts: (1) INTENT: what the composer wants, in musical terms; (2) TECHNIQUES: four to six ids from the catalogue, each with where and how to use it in this score; (3) PLAN: bar by bar, which parts lead, decorate, sustain or rest, so the parts do different things; (4) CAUTIONS: three short things to avoid (including voice-leading problems in this style). Do not write any notes.',
    ].join('\n'),
  };
}

/**
 * A brief built from the melody itself (the "tune-aware" brief): the engine reads the top singing line, proposes the style that fits it best, names that style's techniques and a few more
 * found for the request, and adds the texture plan and the rules as guidance. `style` picks one of the suggestions (0 is the best fit); `techniqueLimit` caps the techniques named.
 * Returns undefined when the line has too few notes to read.
 */
export function composeTuneAwareBrief(input: BriefInput & { style?: number; techniqueLimit?: number }): { brief: string; style: string; techniques: string[] } | undefined {
  const profile = melodyProfile(input.score, { fromMeasure: input.range.fromMeasure, toMeasure: input.range.toMeasure });
  if (!profile) return undefined;
  const ideas = suggestStyles(profile, 3);
  const pick = ideas[Math.min(input.style ?? 0, ideas.length - 1)]!;
  const found = selectTechniques(input.library, { text: input.request }, 4).map((r) => r.technique.id);
  const limit = input.techniqueLimit ?? 5;
  const ids = [...new Set([...pick.techniques, ...found, 'rhythm.layering'])].filter((id) => input.library.some((t) => t.id === id)).slice(0, limit);
  const parts = [
    `WHAT THE COMPOSER WANTS: ${input.request}`,
    `STYLE: ${pick.name}. The melody suggests it because it is ${pick.why.join(', ') || 'a reasonable fit'}. Keep the melody exactly as written; write the other parts and the piano to fit it.`,
    '',
    ...techniqueLines({ ...input, techniques: ids }),
    '',
    ...texturePlan(input.score, input.range),
    '',
    ...RULE_GUIDANCE,
  ];
  return { brief: parts.join('\n'), style: pick.name, techniques: ids };
}

/**
 * The follow-up for the "draft then revise" method: the engine's observations about a draft (rule errors and texture notes), phrased as a request to improve it without changing what already works.
 * Returns undefined when there is nothing to say.
 */
export function reviseRequest(draft: Score, range: ProposalRange, errors: string[]): string | undefined {
  const notes = textureNotes(draft, { fromMeasure: range.fromMeasure, toMeasure: range.toMeasure });
  if (errors.length === 0 && notes.length === 0) return undefined;
  const lines: string[] = ['Here is your draft. The music engine checked it and found the following. Improve the draft to deal with them, and keep everything that already works (the melody, the harmony and the best moments).'];
  if (errors.length > 0) lines.push(`Voice-leading problems (fix these): ${errors.slice(0, 8).join('; ')}${errors.length > 8 ? `; and ${errors.length - 8} more` : ''}.`);
  for (const n of notes) lines.push(`Texture, bars ${n.fromBar + 1}-${n.toBar + 1}: ${n.message}`);
  return lines.join('\n');
}
