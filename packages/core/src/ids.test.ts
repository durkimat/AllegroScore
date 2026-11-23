import { describe, expect, it } from 'vitest';
import { createRandomIds, createSequentialIds, isValidId } from './ids';

describe('ids', () => {
  it('sequential ids are deterministic and unique across kinds', () => {
    const next = createSequentialIds();
    expect([next('note'), next('rest'), next('measure')]).toEqual(['n1', 'r2', 'm3']);
  });

  it('random ids are valid XML ids and unique', () => {
    const next = createRandomIds();
    const ids = Array.from({ length: 1000 }, () => next('note'));
    expect(new Set(ids).size).toBe(1000);
    expect(ids.every(isValidId)).toBe(true);
  });

  it('rejects ids that are not valid XML ids', () => {
    expect(isValidId('1abc')).toBe(false);
    expect(isValidId('a b')).toBe(false);
    expect(isValidId('')).toBe(false);
    expect(isValidId('n-1_x')).toBe(true);
  });
});
