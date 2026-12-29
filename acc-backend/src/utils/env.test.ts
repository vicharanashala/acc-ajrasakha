import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { env, envOrFail } from './env.js';

describe('utils/env', () => {
  const TEST_KEY = '__ACC_VITEST_SAMPLE_KEY__';
  const originalValue = process.env[TEST_KEY];

  beforeEach(() => {
    delete process.env[TEST_KEY];
  });

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env[TEST_KEY];
    } else {
      process.env[TEST_KEY] = originalValue;
    }
    vi.restoreAllMocks();
  });

  it('returns env value when defined', () => {
    process.env[TEST_KEY] = 'configured';
    expect(env(TEST_KEY, 'fallback')).toBe('configured');
  });

  it('returns default value when env key is unset', () => {
    expect(env(TEST_KEY, 'fallback')).toBe('fallback');
    expect(env(TEST_KEY)).toBeNull();
  });

  it('envOrFail returns value when set', () => {
    process.env[TEST_KEY] = 'present';
    expect(envOrFail(TEST_KEY, 'fallback')).toBe('present');
  });

  it('envOrFail warns and returns fallback when unset', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(envOrFail(TEST_KEY, 'safe-fallback')).toBe('safe-fallback');
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
