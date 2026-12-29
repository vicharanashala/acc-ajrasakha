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

import { currentUserChecker } from './currentUserChecker.js';

function makeAction(authHeader?: string, sessionId?: string) {
  return {
    request: {
      headers: {
        ...(authHeader ? { authorization: authHeader } : {}),
        ...(sessionId ? { 'x-session-id': sessionId } : {}),
      },
      query: {},
    },
    response: {},
  } as any;
}

describe('currentUserChecker', () => {
  beforeEach(() => {
    mockGetCurrentUserFromToken.mockReset();
  });

  it('returns null when no token is present', async () => {
    await expect(currentUserChecker(makeAction())).resolves.toBeNull();
  });

  it('returns user when token is valid', async () => {
    const mockUser = { _id: 'u1', email: 'agent@example.com', role: 'call_agent' };
    mockGetCurrentUserFromToken.mockResolvedValue(mockUser);

    const user = await currentUserChecker(makeAction('Bearer valid', 'sess-9'));
    expect(user).toEqual(mockUser);
    expect(mockGetCurrentUserFromToken).toHaveBeenCalledWith('valid', {
      sessionId: 'sess-9',
      enforceSession: true,
    });
  });

  it('throws UnauthorizedError when token returns no user', async () => {
    mockGetCurrentUserFromToken.mockResolvedValue(null);

    await expect(currentUserChecker(makeAction('Bearer ghost'))).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('rethrows UnauthorizedError when auth service rejects token', async () => {
    mockGetCurrentUserFromToken.mockRejectedValue(new UnauthorizedError('invalid signature'));

    await expect(currentUserChecker(makeAction('Bearer bad'))).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('rethrows infrastructure errors from auth service', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetCurrentUserFromToken.mockRejectedValue(new Error('db unavailable'));

    await expect(currentUserChecker(makeAction('Bearer bad'))).rejects.toThrow(
      'db unavailable',
    );
  });
});
