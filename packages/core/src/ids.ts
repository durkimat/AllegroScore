/**
 * Stable IDs for notes, rests, measures, parts and proposals.
 * IDs are written into MusicXML (`<note id="...">`) so they survive a round trip through the renderer.
 * Must be valid XML IDs: start with a letter, only letters, digits, '-' and '_'.
 */
export type EntityKind = 'note' | 'rest' | 'measure' | 'part' | 'proposal' | 'passage' | 'decision';

const PREFIX: Record<EntityKind, string> = {
  note: 'n',
  rest: 'r',
  measure: 'm',
  part: 'p',
  proposal: 'x',
  passage: 'g',
  decision: 'd',
};

export type IdGenerator = (kind: EntityKind) => string;

/** Deterministic, counter-based generator: use in tests and when loading documents. */
export function createSequentialIds(start = 1): IdGenerator {
  let next = start;
  return (kind) => `${PREFIX[kind]}${next++}`;
}

/** Random generator for live editing. Collision-resistant without coordination (e.g. across devices). */
export function createRandomIds(): IdGenerator {
  // Web Crypto exists in browsers, Workers and Node; typed locally so core needs no DOM lib.
  const webCrypto = (globalThis as { crypto?: { randomUUID(): string } }).crypto;
  if (!webCrypto) throw new Error('Web Crypto (crypto.randomUUID) is not available in this environment');
  return (kind) => `${PREFIX[kind]}${webCrypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

const XML_ID = /^[A-Za-z][A-Za-z0-9_-]*$/;
export function isValidId(id: string): boolean {
  return XML_ID.test(id);
}
