const ACC_SESSION_KEY = "acc_session_id";

function readStorage(storage: Storage | undefined): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(ACC_SESSION_KEY);
  } catch {
    return null;
  }
}

export function getSessionId(): string | null {
  if (typeof window === "undefined") return null;
  // Prefer localStorage so reopening or opening another tab in the same browser
  // keeps the active session ID consistent with localStorage-backed auth tokens.
  const localVal = readStorage(window.localStorage);
  if (localVal) return localVal;

  const sessionVal = readStorage(window.sessionStorage);
  if (sessionVal) {
    try {
      window.localStorage.setItem(ACC_SESSION_KEY, sessionVal);
    } catch {
      // ignore storage errors
    }
    return sessionVal;
  }
  return null;
}

export function createNewSessionId(): string {
  const newId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACC_SESSION_KEY, newId);
    } catch {
      // ignore storage errors
    }
    try {
      window.sessionStorage.setItem(ACC_SESSION_KEY, newId);
    } catch {
      // ignore storage errors
    }
  }
  return newId;
}

export function getOrCreateSessionId(): string {
  return getSessionId() || createNewSessionId();
}

export function clearSessionId(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACC_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
  try {
    window.sessionStorage.removeItem(ACC_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}
