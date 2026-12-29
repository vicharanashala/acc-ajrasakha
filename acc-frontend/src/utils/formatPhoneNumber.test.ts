import { describe, it, expect } from 'vitest';
import { formatPhoneNumber } from './formatPhoneNumber';

describe('formatPhoneNumber', () => {
  it('returns empty string for empty input', () => {
    expect(formatPhoneNumber('')).toBe('');
  });

  it('formats 10-digit Indian mobile numbers with +91 prefix', () => {
    expect(formatPhoneNumber('9876543210')).toBe('+91 9876543210');
    expect(formatPhoneNumber('98765 43210')).toBe('+91 9876543210');
  });

  it('formats 12-digit numbers starting with 91', () => {
    expect(formatPhoneNumber('919876543210')).toBe('+91 9876543210');
    expect(formatPhoneNumber('+91-98765-43210')).toBe('+91 9876543210');
  });

  it('preserves international numbers starting with +', () => {
    expect(formatPhoneNumber('+1 415 555 2671')).toBe('+1 415 555 2671');
  });

  it('prefixes remaining numeric strings with +', () => {
    expect(formatPhoneNumber('447700900077')).toBe('+447700900077');
  });
});
