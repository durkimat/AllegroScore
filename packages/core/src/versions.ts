import { applyCommand } from './commands';
import type { IdGenerator } from './ids';
import { voiceKey } from './model';
import type { Score } from './model';
import type { StaffRef } from './selection';
import { applyNotation } from './notation/apply';
import { parseNotation } from './notation/parse';
import { resolveLabel } from './notation/shared';

/**
 * Puts a stored snapshot of some bars (the `before` or `after` of a logged decision) back into a copy of the score, so an earlier version can be seen and heard beside the
 * current one. The score itself is never changed. Only the notes and chord symbols are restored: key, time and layout stay as they are now.
 */
export interface Snapshot {
  notation: string;
  /** The first bar the snapshot was taken from. Without it (older log entries) the bar numbers written in the snapshot are used. */
  barId?: string;
}

export type SnapshotScore =
  | { ok: true; score: Score; fromMeasure: number; toMeasure: number; staves: StaffRef[] }
  | { ok: false; reason: string };

export function scoreWithSnapshot(score: Score, snapshot: Snapshot, nextId: IdGenerator): SnapshotScore {
  const { doc, errors } = parseNotation(snapshot.notation);
  if (errors.length > 0 || doc.measures.length === 0) return { ok: false, reason: 'The saved copy could not be read.' };
  let from = doc.measures[0]!.number - 1;
  if (snapshot.barId !== undefined) {
    from = score.measures.findIndex((m) => m.id === snapshot.barId);
    if (from < 0) return { ok: false, reason: 'The bar it started at has since been deleted.' };
  }
  const to = from + doc.measures.length - 1;
  if (to >= score.measures.length) return { ok: false, reason: 'The score is now shorter than the saved copy.' };

  const staves: StaffRef[] = [];
  for (const def of doc.staves) {
    const resolved = resolveLabel(score, def.label);
    if (typeof resolved === 'string') return { ok: false, reason: `The instruments have changed since: ${resolved}.` };
    staves.push(resolved.staff);
  }

  // Rewrite under today's bar numbers, without the bar headings' key/time/repeat settings, and empty any voice added since.
  const lines: string[] = [];
  let bar = from - 1;
  const written = new Set<string>();
  const clearLaterVoices = () => {
    if (bar < from) return;
    for (const [k, events] of Object.entries(score.measures[bar]!.voices)) {
      const [part, staff, voice] = k.split(':') as [string, string, string];
      const home = staves.find((s) => s.part === part && s.staff === Number(staff));
      if (!home || events.length === 0 || written.has(k)) continue;
      const p = score.parts.find((x) => x.id === part)!;
      lines.push(`${p.staves.length > 1 ? `${part}@${home.staff + 1}` : part}${voice === '1' ? '' : `.${voice}`}:`);
    }
  };
  for (const raw of snapshot.notation.split('\n')) {
    const header = /^\s*m\d+(\s|$)/.exec(raw);
    if (header) {
      clearLaterVoices();
      bar++;
      written.clear();
      const chords = /chords="[^"]*"/.exec(raw);
      lines.push(`m${bar + 1}${chords ? ` ${chords[0]}` : ''}`);
      continue;
    }
    const voiceLine = bar >= from ? /^\s*([A-Za-z][\w@.-]*):/.exec(raw) : null;
    if (voiceLine) {
      const resolved = resolveLabel(score, voiceLine[1]!);
      if (typeof resolved !== 'string') written.add(voiceKey({ ...resolved.staff, voice: resolved.voice }));
    }
    lines.push(raw);
  }
  clearLaterVoices();

  const applied = applyNotation(score, lines.join('\n'), { nextId, range: { fromMeasure: from, toMeasure: to, staves } });
  if (applied.errors.length > 0) return { ok: false, reason: `It no longer fits the bars as they are now (${applied.errors[0]}).` };
  return { ok: true, score: applyCommand(score, { type: 'batch', commands: applied.commands }), fromMeasure: from, toMeasure: to, staves };
}
