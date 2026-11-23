import type { Analysis, Problem } from '@allegroscore/core';

/**
 * Library tags that describe what is going on in the passage, worked out from the engine's own analysis and the rule problems found,
 * so techniques are retrieved from what the music needs and not only from the words of the request.
 */
export function groundingTags(analysis: Analysis | undefined, problems: Problem[], task: string): string[] {
  const tags = new Set<string>();
  const t = task.toLowerCase();
  if (analysis) {
    for (const c of analysis.cadences) {
      tags.add('cadence');
      if (c.kind.startsWith('authentic')) tags.add('authentic');
      if (c.kind === 'plagal') tags.add('plagal');
      if (c.kind === 'half') tags.add('half');
      if (c.kind === 'deceptive') tags.add('deceptive');
    }
    if (analysis.nonChordTones.length > 0) tags.add('non-chord-tone');
    if (analysis.nonChordTones.some((n) => n.kind === 'suspension')) {
      tags.add('suspension');
      tags.add('resolution');
    }
    if (analysis.nonChordTones.some((n) => n.kind === 'passing')) tags.add('passing');
    if (analysis.nonChordTones.some((n) => n.kind === 'neighbour')) tags.add('neighbour');
    if (analysis.lines.some((l) => l.leaps.length > 0)) {
      tags.add('leap');
      tags.add('smooth');
    }
    if (analysis.harmony.some((h) => h.chord && h.roman?.startsWith('V') && h.chord.quality !== 'minor')) tags.add('dominant');
  }
  for (const p of problems) {
    if (p.code === 'parallel-perfects' || p.code === 'hidden-perfects') {
      tags.add('parallel');
      tags.add('voice-leading');
    }
    if (p.code === 'leading-tone' || p.code === 'doubled-leading-tone') {
      tags.add('leading-tone');
      tags.add('resolution');
    }
    if (p.code === 'suspension-resolution') {
      tags.add('suspension');
      tags.add('resolution');
    }
    if (p.code === 'voice-range' || p.code === 'voice-spacing' || p.code === 'voice-crossing') {
      tags.add('spacing');
      tags.add('range');
    }
    if (p.code === 'melodic-leap') {
      tags.add('leap');
      tags.add('smooth');
    }
  }
  if (/harmoni[sz]e|chord|four.part|satb|part.writing/.test(t)) {
    tags.add('harmonise');
    tags.add('chorale');
    tags.add('part-writing');
  }
  if (/accompaniment|left hand|pattern/.test(t)) tags.add('accompaniment');
  return [...tags];
}
