import { MAX_CLIENT_AGE_MS, resolveClientTime } from './client-time.js';

const NOW = new Date('2026-12-21T12:00:00.000Z');

describe('resolveClientTime', () => {
  it('uses the server time when nothing is claimed', () => {
    expect(resolveClientTime(undefined, NOW)).toBe(NOW);
  });

  it('believes a recent time', () => {
    const claimed = '2026-12-21T10:30:00.000Z';
    expect(resolveClientTime(claimed, NOW).toISOString()).toBe(claimed);
  });

  it('falls back to now for garbage', () => {
    expect(resolveClientTime('not a date', NOW)).toBe(NOW);
  });

  it('falls back to now for a time that is too old', () => {
    const old = new Date(NOW.getTime() - MAX_CLIENT_AGE_MS - 1000);
    expect(resolveClientTime(old.toISOString(), NOW)).toBe(NOW);
  });

  it('falls back to now for a time far in the future', () => {
    expect(resolveClientTime('2026-12-22T12:00:00.000Z', NOW)).toBe(NOW);
  });

  it('caps a slightly fast clock at now', () => {
    expect(resolveClientTime('2026-12-21T12:01:00.000Z', NOW)).toEqual(NOW);
  });

  it('never goes before the given floor', () => {
    const floor = new Date('2026-12-21T11:00:00.000Z');
    expect(
      resolveClientTime('2026-12-21T10:00:00.000Z', NOW, floor),
    ).toEqual(floor);
  });
});
