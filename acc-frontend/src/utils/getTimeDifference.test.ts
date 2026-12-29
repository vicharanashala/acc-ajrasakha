import { describe, it, expect } from 'vitest';
import { getTimeDifference } from './getTimeDifference';

describe('getTimeDifference', () => {
  it('returns undefined when either timestamp is missing', () => {
    expect(getTimeDifference(undefined, '2026-01-01T00:00:00Z')).toBeUndefined();
    expect(getTimeDifference('2026-01-01T00:00:00Z', undefined)).toBeUndefined();
  });

  it('formats differences under one hour in minutes', () => {
    expect(
      getTimeDifference('2026-01-01T10:00:00Z', '2026-01-01T10:42:00Z'),
    ).toBe('42m');
  });

  it('formats differences under 24 hours in hours and minutes', () => {
    expect(
      getTimeDifference('2026-01-01T10:00:00Z', '2026-01-01T13:25:00Z'),
    ).toBe('3h 25m');
  });

  it('formats multi-day differences in days and hours', () => {
    expect(
      getTimeDifference('2026-01-01T00:00:00Z', '2026-01-03T05:30:00Z'),
    ).toBe('2d 5h');
  });
});
