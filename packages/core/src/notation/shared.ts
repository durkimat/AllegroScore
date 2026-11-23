import type { Dots, DurationBase } from '../duration';
import type { ClefSign, KeySignature, Part, Score } from '../model';
import type { StaffRef } from '../selection';

export const NOTATION_VERSION = '0.2';

export const DURATION_LETTER: Record<DurationBase, string> = { whole: 'w', half: 'h', quarter: 'q', eighth: 'e', '16th': 's', '32nd': 't' };
export const LETTER_DURATION: Record<string, DurationBase> = { w: 'whole', h: 'half', q: 'quarter', e: 'eighth', s: '16th', t: '32nd' };
export const DOT_TEXT: Record<Dots, string> = { 0: '', 1: '.', 2: '..' };

export const CLEFS: readonly ClefSign[] = ['treble', 'bass', 'alto', 'tenor', 'treble8vb', 'treble8va', 'percussion'];

export const KEY_TONICS = {} as { major: string[]; minor: string[] };
const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
KEY_TONICS.major = MAJOR;
KEY_TONICS.minor = MINOR;

export function keyToText(k: KeySignature): string {
  const table = k.mode === 'major' ? MAJOR : MINOR;
  const tonic = table[k.fifths + 7];
  if (!tonic) throw new Error(`Key with ${k.fifths} fifths is out of range`);
  return `${tonic} ${k.mode}`;
}

export function textToKey(tonic: string, mode: string): KeySignature | undefined {
  if (mode !== 'major' && mode !== 'minor') return undefined;
  const i = (mode === 'major' ? MAJOR : MINOR).indexOf(tonic);
  return i < 0 ? undefined : { fifths: i - 7, mode };
}

/** Label of a staff in the notation: the part id, plus `@<staff>` (1-based) when the part has several staves. */
export function staffLabel(part: Part, staff: number): string {
  return part.staves.length > 1 ? `${part.id}@${staff + 1}` : part.id;
}

export function voiceLabel(part: Part, staff: number, voice: number): string {
  return voice === 1 ? staffLabel(part, staff) : `${staffLabel(part, staff)}.${voice}`;
}

export interface ResolvedLabel {
  staff: StaffRef;
  voice: number;
}

/** Resolves `S1`, `PNO@2`, `PNO@2.2` against a score. Returns an error message string if it cannot be resolved. */
export function resolveLabel(score: Score, label: string): ResolvedLabel | string {
  const m = /^([A-Za-z][A-Za-z0-9_-]*)(?:@(\d+))?(?:\.(\d+))?$/.exec(label);
  if (!m) return `bad voice label '${label}'`;
  const part = score.parts.find((p) => p.id === m[1]);
  if (!part) return `unknown part '${m[1]}'`;
  let staff = 0;
  if (m[2] !== undefined) staff = Number(m[2]) - 1;
  else if (part.staves.length > 1) return `part '${part.id}' has ${part.staves.length} staves; write ${part.id}@1 or ${part.id}@2`;
  if (staff < 0 || staff >= part.staves.length) return `part '${part.id}' has no staff ${staff + 1}`;
  const voice = m[3] !== undefined ? Number(m[3]) : 1;
  if (voice < 1) return `voice numbers start at 1 ('${label}')`;
  return { staff: { part: part.id, staff }, voice };
}
