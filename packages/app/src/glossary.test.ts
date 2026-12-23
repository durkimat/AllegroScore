import { expect, it } from 'vitest';
import { GLOSSARY } from './glossary';
import { plain } from './plain';

it('explains the theory words that rule messages use', () => {
  const terms = GLOSSARY.map(([t]) => t.toLowerCase()).join(' ');
  for (const word of ['parallel', 'fifth', 'octave', 'leading tone', 'suspension', 'semitone', 'voice crossing']) expect(terms).toContain(word);
  expect(new Set(GLOSSARY.map(([t]) => t)).size).toBe(GLOSSARY.length);
  expect(plain('m1 a/b: parallel fifths (C4-G3 to D4-A3)').title).toContain('parallel fifths');
});
