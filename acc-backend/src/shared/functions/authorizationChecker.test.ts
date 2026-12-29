import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnauthorizedError } from 'routing-controllers';

const mockGetCurrentUserFromToken = vi.fn();

vi.mock('routing-controllers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('routing-controllers')>();
  return {
    ...actual,
    getFromContainer: vi.fn(() => ({
      getCurrentUserFromToken: mockGetCurrentUserFromToken,
    })),
  };
});

import { authorizationChecker } from './authorizationChecker.js';

function makeAction(opts: {
  authHeader?: string;
  queryToken?: string;
  sessionId?: string;
}) {
  return {
    request: {
      headers: {
        ...(opts.authHeader ? { authorization: opts.authHeader } : {}),
        ...(opts.sessionId ? { 'x-session-id': opts.sessionId } : {}),
      },
      query: {
        ...(opts.queryToken ? { token: opts.queryToken } : {}),
      },
    },
    response: {},
  } as any;
}

describe('authorizationChecker', () => {
  beforeEach(() => {
    mockGetCurrentUserFromToken.mockReset();
  });

  it('returns false when no token is provided', async () => {
    await expect(authorizationChecker(makeAction({}))).resolves.toBe(false);
    expect(mockGetCurrentUserFromToken).not.toHaveBeenCalled();
  });

  it('allows active user with matching role', async () => {
    mockGetCurrentUserFromToken.mockResolvedValue({
      _id: 'u1',
      role: 'call_agent',
      isBlocked: false,
    });

    const allowed = await authorizationChecker(
      makeAction({ authHeader: 'Bearer token-123', sessionId: 'sess-1' }),
      ['call_agent', 'supervisor'],
    );
    expect(allowed).toBe(true);
    expect(mockGetCurrentUserFromToken).toHaveBeenCalledWith('token-123', {
      sessionId: 'sess-1',
      enforceSession: true,
    });
  });

  it('denies user whose role is not allowed', async () => {
    mockGetCurrentUserFromToken.mockResolvedValue({
      _id: 'u1',
      role: 'call_agent',
      isBlocked: false,
    });

    const allowed = await authorizationChecker(
      makeAction({ authHeader: 'Bearer token-123' }),
      ['admin'],
    );
    expect(allowed).toBe(false);
  });

  it('denies blocked user for non-moderator/expert roles', async () => {
    mockGetCurrentUserFromToken.mockResolvedValue({
      _id: 'u1',
      role: 'call_agent',
      isBlocked: true,
    });

    await expect(
      authorizationChecker(makeAction({ authHeader: 'Bearer token-123' })),
    ).resolves.toBe(false);
  });

  it('denies inactive moderator or expert', async () => {
    mockGetCurrentUserFromToken.mockResolvedValue({
      _id: 'u2',
      role: 'moderator',
      status: 'in-active',
    });

    await expect(
      authorizationChecker(makeAction({ authHeader: 'Bearer token-123' })),
    ).resolves.toBe(false);
  });

  it('returns false when auth throws UnauthorizedError', async () => {
    mockGetCurrentUserFromToken.mockRejectedValue(new UnauthorizedError('expired'));

    await expect(
      authorizationChecker(makeAction({ queryToken: 'bad-token' })),
    ).resolves.toBe(false);
  });

  it('rethrows infrastructure errors from auth service', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetCurrentUserFromToken.mockRejectedValue(new Error('db unavailable'));

    await expect(
      authorizationChecker(makeAction({ queryToken: 'bad-token' })),
    ).rejects.toThrow('db unavailable');
  });
});
