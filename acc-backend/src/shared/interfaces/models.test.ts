import { describe, it, expect } from 'vitest';
import {
  VOICE_HANDLER_ROLES,
  isVoiceHandlerRole,
  getDefaultDailyTarget,
} from './models.js';

describe('shared/interfaces/models helpers', () => {
  it('defines expected voice handler roles', () => {
    expect(VOICE_HANDLER_ROLES).toEqual(['call_agent', 'supervisor']);
  });

  it('identifies voice handler roles accurately', () => {
    expect(isVoiceHandlerRole('call_agent')).toBe(true);
    expect(isVoiceHandlerRole('supervisor')).toBe(true);
    expect(isVoiceHandlerRole('admin')).toBe(false);
    expect(isVoiceHandlerRole('expert')).toBe(false);
    expect(isVoiceHandlerRole(undefined)).toBe(false);
  });

  it('returns default daily target based on role', () => {
    expect(getDefaultDailyTarget('supervisor')).toBe(25);
    expect(getDefaultDailyTarget('call_agent')).toBe(45);
    expect(getDefaultDailyTarget(undefined)).toBe(45);
  });
});
