import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  useAuthStore,
} from "@/stores/auth-store";
import { AuthService, RefreshAuthError } from "@/hooks/services/authService";
import { clearSessionId, getSessionId } from "@/lib/session";

const authService = new AuthService();
let refreshPromise: Promise<{ token: string | null; authRejected: boolean }> | null = null;

export const getAccessToken = (): string | null => {
  return (
    localStorage.getItem(ACCESS_TOKEN_KEY) ||
    useAuthStore.getState().accessToken
  );
};

function isTokenExpiringSoon(token: string | null, bufferSeconds: number = 60): boolean {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp !== "number") return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return payload.exp - nowSec <= bufferSeconds;
  } catch {
    return false;
  }
}

async function runWithCrossTabRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    try {
      return await navigator.locks.request("acc-auth-refresh", fn);
    } catch {
      return await fn();
    }
  }
  return await fn();
}

const refreshAccessTokenInternal = async (
  failedToken?: string
): Promise<{ token: string | null; authRejected: boolean }> => {
  if (refreshPromise) return refreshPromise;

  refreshPromise = runWithCrossTabRefreshLock(async () => {
    try {
      // Another tab may have already rotated the tokens while we waited for the lock
      const latestAccess = localStorage.getItem(ACCESS_TOKEN_KEY);
      const latestRefresh = localStorage.getItem(REFRESH_TOKEN_KEY);
      if (
        failedToken &&
        latestAccess &&
        latestAccess !== failedToken &&
        !isTokenExpiringSoon(latestAccess, 10)
      ) {
        if (latestRefresh) {
          useAuthStore.getState().setTokens(latestAccess, latestRefresh);
        }
        return { token: latestAccess, authRejected: false };
      }

      const refresh = latestRefresh || useAuthStore.getState().refreshToken;
      if (!refresh) return { token: null, authRejected: true };

      const res = await authService.refreshToken(refresh);
      useAuthStore.getState().setTokens(res.accessToken, res.refreshToken);
      return { token: res.accessToken, authRejected: false };
    } catch (err) {
      if (err instanceof RefreshAuthError && (err.status === 401 || err.status === 403)) {
        return { token: null, authRejected: true };
      }
      // Transient network / 5xx error: do not treat as revoked session
      return { token: null, authRejected: false };
    } finally {
      refreshPromise = null;
    }
  });

  return refreshPromise;
};

export const refreshAccessToken = async (): Promise<string | null> => {
  const result = await refreshAccessTokenInternal();
  return result.token;
};

const executeFetch = async (
  url: string,
  options: RequestInit,
  token: string | null,
  timeoutMs: number
): Promise<Response> => {
  const isFormData = options.body instanceof FormData;
  const sessionId = getSessionId();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(sessionId ? { "X-Session-Id": sessionId } : {}),
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, headers, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
};

export const apiFetch = async <T>(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 60000
): Promise<T | null> => {
  try {
    let token = getAccessToken();
    if (token && isTokenExpiringSoon(token, 60)) {
      const proactive = await refreshAccessTokenInternal(token);
      if (proactive.token) {
        token = proactive.token;
      }
    }

    let res = await executeFetch(url, options, token, timeoutMs);
    let refreshRejected = false;

    if (res.status === 401) {
      const refreshRes = await refreshAccessTokenInternal(token || undefined);
      refreshRejected = refreshRes.authRejected;
      if (refreshRes.token) {
        token = refreshRes.token;
        res = await executeFetch(url, options, token, timeoutMs);
      } else if (!refreshRejected) {
        throw new Error("Temporary connection issue while refreshing session. Please try again.");
      }
    }

    if (res.status === 204) {
      return undefined as T;
    }
    if (res.status === 404 && options?.method === "PUT") {
      return null as T;
    }

    const text = await res.text();
    const safeJson = (t: string) => {
      try {
        return t ? JSON.parse(t) : null;
      } catch {
        return null;
      }
    };

    const data = safeJson(text);

    if (!res.ok) {
      if (res.status === 401) {
        console.warn("Unauthorized request, clearing user and redirecting to login");
        clearSessionId();
        useAuthStore.getState().clearUser();
        if (!window.location.pathname.startsWith("/auth")) {
          window.location.href = "/auth";
        }
        return null;
      }

      let errorMessage = `Request failed with status ${res.status}`;
      if (data?.message) {
        errorMessage = data.message;
      } else if (res.statusText) {
        errorMessage = res.statusText;
      } else if (text && text.length < 200) {
        errorMessage = text;
      }

      throw new Error(errorMessage);
    }

    return data as T;
  } catch (error: any) {
    if (error.name === "AbortError") {
      throw new Error("Request timed out. Please try again.");
    }
    throw error;
  }
};
