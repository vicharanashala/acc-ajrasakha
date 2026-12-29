import { describe, it, expect } from 'vitest';
import {
  COORDINATOR_ROLES,
  USER_ROLES,
  isCoordinatorRole,
} from './roles';

describe('lib/roles', () => {
  it('includes all coordinator roles within USER_ROLES without duplicates', () => {
    for (const role of COORDINATOR_ROLES) {
      expect(USER_ROLES).toContain(role);
    }
    expect(new Set(USER_ROLES).size).toBe(USER_ROLES.length);
  });

  it('identifies coordinator roles correctly', () => {
    expect(isCoordinatorRole('district_coordinator')).toBe(true);
    expect(isCoordinatorRole('block_coordinator')).toBe(true);
    expect(isCoordinatorRole('village_volunteer')).toBe(true);

    expect(isCoordinatorRole('call_agent')).toBe(false);
    expect(isCoordinatorRole('supervisor')).toBe(false);
    expect(isCoordinatorRole('admin')).toBe(false);
    expect(isCoordinatorRole(null)).toBe(false);
    expect(isCoordinatorRole(undefined)).toBe(false);
  });
});
