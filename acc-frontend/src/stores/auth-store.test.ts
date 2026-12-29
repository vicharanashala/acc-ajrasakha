import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  useAuthStore,
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
} from './auth-store';

describe('stores/auth-store', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.getState().clearUser();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('setAuth stores user and tokens in state and localStorage', () => {
    const user = {
      uid: 'u1',
      email: 'agent@annam.ai',
      name: 'ACC Agent',
      role: 'call_agent',
    };

    useAuthStore.getState().setAuth(user, 'access-1', 'refresh-1');

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.user).toEqual(user);
    expect(state.accessToken).toBe('access-1');
    expect(state.refreshToken).toBe('refresh-1');
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe('access-1');
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-1');
  });

  it('setTokens updates tokens without dropping user', () => {
    useAuthStore
      .getState()
      .setAuth({ uid: 'u1', email: 'a@b.com', name: 'A' }, 'a1', 'r1');
    useAuthStore.getState().setTokens('a2', 'r2');

    const state = useAuthStore.getState();
    expect(state.user?.uid).toBe('u1');
    expect(state.accessToken).toBe('a2');
    expect(state.refreshToken).toBe('r2');
  });

  it('updateUser merges partial updates into existing user', () => {
    useAuthStore
      .getState()
      .setUser({ uid: 'u1', email: 'a@b.com', name: 'Old Name', role: 'call_agent' });
    useAuthStore.getState().updateUser({ name: 'New Name' });

    expect(useAuthStore.getState().user).toEqual({
      uid: 'u1',
      email: 'a@b.com',
      name: 'New Name',
      role: 'call_agent',
    });
  });

  it('clearUser clears tokens and resets auth state', () => {
    useAuthStore
      .getState()
      .setAuth({ uid: 'u1', email: 'a@b.com', name: 'A' }, 'a1', 'r1');
    localStorage.setItem('user-id', 'u1');

    useAuthStore.getState().clearUser();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.refreshToken).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem('user-id')).toBeNull();
  });

  it('logout calls /auth/logout and clears user state', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));

    useAuthStore
      .getState()
      .setAuth({ uid: 'u1', email: 'a@b.com', name: 'A' }, 'a1', 'r1');

    await useAuthStore.getState().logout();

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/auth/logout'),
      expect.objectContaining({ method: 'POST' }),
    );
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
  });
});
