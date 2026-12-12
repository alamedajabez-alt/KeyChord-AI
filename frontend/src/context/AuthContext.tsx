import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  setUnauthorizedHandler,
} from '../services/api';
import type { AuthUser } from '../types/music';

/**
 * Who is signed in is decided by the SERVER (an HttpOnly session cookie that scripts cannot read).
 * This context only mirrors what GET /api/auth/me says. Nothing here is stored in localStorage and nothing
 * here is trusted by the backend: a tampered value in this object changes what the UI shows, never what data
 * the API returns.
 */
type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  /** True when a signed-in session was lost (expired, signed out elsewhere); the sign-in page explains it. */
  sessionExpired: boolean;
  login: (input: { email: string; password: string }) => Promise<void>;
  register: (input: { name: string; email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [sessionExpired, setSessionExpired] = useState(false);
  const userIdRef = useRef<string | null>(null);

  const applyUser = useCallback((next: AuthUser | null) => {
    userIdRef.current = next?.id ?? null;
    setUser(next);
    setStatus(next ? 'authenticated' : 'anonymous');
  }, []);

  // Any protected request that comes back 401 means the session is gone: return to the sign-in page.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (userIdRef.current !== null) setSessionExpired(true);
      applyUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, [applyUser]);

  // Ask the server who we are on load...
  useEffect(() => {
    let cancelled = false;
    fetchCurrentUser()
      .then((u) => {
        if (!cancelled) applyUser(u);
      })
      .catch(() => {
        if (!cancelled) applyUser(null); // server unreachable: treat as signed out; the sign-in form reports the problem
      });
    return () => {
      cancelled = true;
    };
  }, [applyUser]);

  // ...and again whenever the tab regains focus. The cookie is shared by every tab of this browser, so a sign-out
  // or a different account signing in from another tab must be noticed here instead of leaving stale data on screen.
  useEffect(() => {
    let inFlight = false;
    const recheck = () => {
      if (document.visibilityState !== 'visible' || inFlight || userIdRef.current === null) return;
      inFlight = true;
      fetchCurrentUser()
        .then((u) => {
          if (u === null) {
            setSessionExpired(true);
            applyUser(null);
          } else if (u.id !== userIdRef.current) {
            applyUser(u); // another account took over this browser: show that account's data, not the old one's
          }
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [applyUser]);

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      const u = await loginAccount(input);
      setSessionExpired(false);
      applyUser(u);
    },
    [applyUser]
  );

  const register = useCallback(
    async (input: { name: string; email: string; password: string }) => {
      const u = await registerAccount(input);
      setSessionExpired(false);
      applyUser(u);
    },
    [applyUser]
  );

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } catch {
      // Even if the request failed, forget the user locally; the next protected request re-checks with the server.
    }
    setSessionExpired(false);
    applyUser(null);
  }, [applyUser]);

  const value = useMemo(
    () => ({ user, status, sessionExpired, login, register, logout }),
    [user, status, sessionExpired, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
