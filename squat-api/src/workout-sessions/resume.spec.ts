import { describe, expect, it } from '@jest/globals';
import { canResume, RESUME_WINDOW_MS } from './resume.js';

describe('canResume', () => {
  const now = new Date('2026-12-12T18:00:00.000Z');
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it('allows a recently finished workout', () => {
    expect(canResume(ago(60_000), now)).toBe(true);
    expect(canResume(ago(RESUME_WINDOW_MS), now)).toBe(true);
  });

  it('refuses an old or unfinished workout', () => {
    expect(canResume(ago(RESUME_WINDOW_MS + 1), now)).toBe(false);
    expect(canResume(null, now)).toBe(false);
  });
});
