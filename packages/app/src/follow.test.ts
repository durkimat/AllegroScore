import { describe, expect, it } from 'vitest';
import { followLine } from './follow';

const first = { top: 100, height: 1000 };
const next = { top: 1150, height: 1000 };

describe('following playback down the page', () => {
  it('shows a tall line from the same place as the one before', () => {
    expect(followLine({ scrollTop: 600, viewHeight: 400, from: first, to: next })).toBe(1650);
    expect(followLine({ scrollTop: 80, viewHeight: 400, from: first, to: next })).toBe(1130);
  });
  it('stays still when the line is already in full view', () => {
    expect(followLine({ scrollTop: 0, viewHeight: 900, from: { top: 50, height: 300 }, to: { top: 400, height: 300 } })).toBeUndefined();
  });
  it('brings a line that fits fully into view', () => {
    expect(followLine({ scrollTop: 0, viewHeight: 500, to: { top: 700, height: 300 } })).toBe(680);
  });
  it('never goes past the ends of the line it moves to', () => {
    expect(followLine({ scrollTop: 3000, viewHeight: 400, from: first, to: next })).toBe(1770);
    expect(followLine({ scrollTop: 0, viewHeight: 400, from: next, to: first })).toBe(80);
  });
});
