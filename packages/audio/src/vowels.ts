/**
 * Which vowel to sing for a written syllable. Latin (most choral texts here) is sung as it is spelled, so this is exact for it; for English and other languages it is
 * only a first guess from the spelling ("love" is sung as "o"), which is still nearer than one "aah" for every word.
 */
export type Vowel = 'a' | 'e' | 'i' | 'o' | 'u';

const PLAIN: Record<string, Vowel> = { a: 'a', e: 'e', i: 'i', o: 'o', u: 'u', y: 'i' };

export function vowelOf(syllable: string): Vowel | undefined {
  // accents off; a u after q, ng or a leading g before another vowel is a glide ("qui", "san-guis"), and so is a y at the start
  const s = syllable.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/æ|œ/g, 'e').replace(/(q|ng|^g)u(?=[aeio])/g, '$1').replace(/^y(?=[aeiou])/, '');
  const run = /[aeiouy]+/.exec(s)?.[0];
  if (!run) return undefined;
  if (run.startsWith('oo')) return 'u';
  if (run.startsWith('ee') || run.startsWith('ea')) return 'i';
  if (run.startsWith('ae') || run.startsWith('oe') || run.startsWith('ai') || run.startsWith('ay') || run.startsWith('ei') || run.startsWith('ey')) return 'e';
  return PLAIN[run[0]!];
}
