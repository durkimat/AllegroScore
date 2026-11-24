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

/**
 * Random generator for live editing. Collision-resistant without coordination (e.g. across devices).
 * `crypto.randomUUID` only exists on secure pages (HTTPS or localhost), so on a plain-HTTP address such as a home server on the local network it is
 * missing; `crypto.getRandomValues` works everywhere, so it is used then (same 48 random bits per id).
 */
export function createRandomIds(): IdGenerator {
  // Web Crypto exists in browsers, Workers and Node; typed locally so core needs no DOM lib.
  const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.randomUUID) return (kind) => `${PREFIX[kind]}${c.randomUUID!().replace(/-/g, '').slice(0, 12)}`;
  if (c?.getRandomValues) {
    return (kind) => {
      const bytes = c.getRandomValues!(new Uint8Array(6));
      return `${PREFIX[kind]}${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    };
  }
  throw new Error('Web Crypto is not available in this environment, so random ids cannot be made');
}

const XML_ID = /^[A-Za-z][A-Za-z0-9_-]*$/;
export function isValidId(id: string): boolean {
  return XML_ID.test(id);
}
