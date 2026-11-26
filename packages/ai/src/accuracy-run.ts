/** Runs the accuracy items through Prof and marks them. The provider is passed in, so a scripted one can rehearse it. */
import { DEFAULT_RULE_SETTINGS, applyCommand, createSequentialIds } from '@allegroscore/core';
import type { Command } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { itemNotation, markChord, markFault, markWritten, answerLine } from './accuracy';
import { markComposed, markHidden } from './accuracy-hard';
import type { Item } from './accuracy';
import { askProf } from './prof';
import type { ProfProvider } from './provider';

/** `prof`: as the app asks (library, engine analysis, rule list). `bare`: the same question without them. */
export type Condition = 'prof' | 'bare';

export interface Row {
  id: string;
  kind: Item['kind'];
  heldOut: boolean;
  condition: Condition;
  run: number;
  /** Undefined for explanations (a person marks them) and when the request failed. */
  right?: boolean;
  /** Chords: root and quality both right. */
  alsoQuality?: boolean;
  /** Composing: how many of the demands were met, out of how many. */
  met?: number;
  demands?: number;
  expect: string;
  answer: string;
  reply: string;
  detail?: string;
  error?: string;
}

export async function runItem(item: Item, condition: Condition, run: number, provider: ProfProvider, retrieval: 'words' | 'model' = 'words'): Promise<Row> {
  const row: Row = { id: item.id, kind: item.kind, heldOut: item.heldOut, condition, run, expect: item.expect, answer: '', reply: '' };
  try {
    const r = await askProf({ provider, score: item.score, task: item.task, range: item.range, nextId: createSequentialIds(100_000), settings: DEFAULT_RULE_SETTINGS, library: LIBRARY, quality: 'quick', ambition: 'conservative', grounding: condition === 'prof', retrieval });
    row.reply = r.message;
    if (item.kind === 'spot-error') {
      row.answer = answerLine(r.message) ?? '';
      row.right = markFault(item, r.message);
    } else if (item.kind === 'hidden-faults') {
      row.answer = answerLine(r.message) ?? '';
      const m = markHidden(item, r.message);
      row.right = m.exact;
      row.detail = `found ${m.found}, missed ${m.missed}, invented ${m.invented}`;
    } else if (item.kind === 'compose') {
      // the first option Prof would show; options that broke the app's checks have already been dropped
      const first = r.proposals[0];
      if (!first) {
        row.right = false;
        row.detail = `no option passed the app's checks (${r.rejected.map((x) => x.errors[0]).join(' | ').slice(0, 300)})`;
      } else {
        const written = applyCommand(item.score, { type: 'batch', commands: first.commands as Command[] });
        const results = markComposed(item, written);
        row.right = results.every((x) => x.met);
        row.met = results.filter((x) => x.met).length;
        row.demands = results.length;
        row.answer = itemNotation({ ...item, score: written });
        row.detail = results.filter((x) => !x.met).map((x) => `not met: ${x.demand}`).join('; ');
      }
    } else if (item.kind === 'chord' || item.kind === 'hard-chord') {
      row.answer = answerLine(r.message) ?? '';
      const m = markChord(item, r.message);
      row.right = m.root;
      row.alsoQuality = m.both;
    } else if (item.kind === 'use-technique') {
      // the first option Prof would show; if every option failed the app's checks, there is nothing the composer could use
      const first = r.proposals[0];
      if (!first) {
        row.right = false;
        row.detail = `no option passed the checks (${r.rejected.map((x) => x.errors[0]).join(' | ').slice(0, 300)})`;
      } else {
        const written = applyCommand(item.score, { type: 'batch', commands: first.commands as Command[] });
        const m = markWritten(item, written);
        row.right = m.found;
        row.answer = itemNotation({ ...item, score: written });
        row.detail = `${m.ruleErrors} rule errors; a "not found" needs a look by a person`;
      }
    } else row.answer = r.message;
  } catch (e) {
    row.error = (e as Error).message;
  }
  return row;
}

export interface Tally { asked: number; answered: number; right: number; /** Composing: demands met and asked, over all items. */ met?: number; demands?: number }

/** Marks by kind and condition, with held-out items also counted on their own. Failed requests are not counted as wrong. */
export function tally(rows: Row[]): Record<string, Tally> {
  const out: Record<string, Tally> = {};
  for (const r of rows) {
    if (r.kind === 'explain') continue;
    for (const key of [`${r.condition} ${r.kind}`, ...(r.heldOut ? [`${r.condition} ${r.kind} (held out)`] : [])]) {
      const t = (out[key] ??= { asked: 0, answered: 0, right: 0 });
      t.asked++;
      if (!r.error) t.answered++;
      if (r.right) t.right++;
      if (r.demands !== undefined) { t.met = (t.met ?? 0) + r.met!; t.demands = (t.demands ?? 0) + r.demands; }
    }
  }
  return out;
}

/** The explanations as a sheet to tick, shuffled by a fixed rule and without saying which condition wrote which. The key is returned separately. */
export function markingSheet(rows: Row[], items: Item[]): { sheet: string; key: string } {
  const mine = rows.filter((r) => r.kind === 'explain' && !r.error);
  const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1_000_003, 7);
  const shuffled = [...mine].sort((a, b) => hash(`${a.id}${a.condition}${a.run}`) - hash(`${b.id}${b.condition}${b.run}`));
  const sheet = ['# Explanations to mark', 'Tick each point the answer gets right. Under "Wrong", write anything it states that is false. You do not know which method wrote which answer: please do not look at the key until you have finished.', ''];
  const key: string[] = ['answer,item,method,run'];
  shuffled.forEach((r, i) => {
    const item = items.find((x) => x.id === r.id)!;
    sheet.push(`## Answer ${i + 1}`, `**Question:** ${item.task.replace('Question only, do not write music. ', '')}`, '', r.answer || '(no answer)', '', ...(item.checklist ?? []).map((p) => `- [ ] ${p}`), '- Wrong: ', '');
    key.push(`${i + 1},${r.id},${r.condition},${r.run}`);
  });
  return { sheet: sheet.join('\n'), key: key.join('\n') + '\n' };
}
