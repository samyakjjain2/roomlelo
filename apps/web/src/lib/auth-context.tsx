'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AuthSessionResponse,
  AuthUser,
  ConsentPurpose,
  SendEmailOtpResponse,
  SendOtpResponse,
  UserRole,
} from '@roomrenter/contracts';

const STORAGE_KEY = 'rr_auth_session_v1';
const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  storageMode: 'postgres' | 'memory_dev' | null;
  ready: boolean;
  sendOtp: (phoneE164: string) => Promise<SendOtpResponse>;
  verifyOtp: (input: {
    phoneE164: string;
    otp: string;
    fullName?: string;
    consents?: Array<{ purpose: ConsentPurpose; policyVersion: string; granted: boolean }>;
  }) => Promise<AuthSessionResponse>;
  sendEmailOtp: (email: string) => Promise<SendEmailOtpResponse>;
  verifyEmailOtp: (input: {
    email: string;
    otp: string;
    fullName?: string;
    consents?: Array<{ purpose: ConsentPurpose; policyVersion: string; granted: boolean }>;
  }) => Promise<AuthSessionResponse>;
  loginWithGoogle: (
    credential: string,
    consents?: Array<{ purpose: ConsentPurpose; policyVersion: string; granted: boolean }>,
  ) => Promise<AuthSessionResponse>;
  switchRole: (role: UserRole, enableIfMissing?: boolean) => Promise<AuthSessionResponse>;
  rotateRefreshToken: () => Promise<AuthSessionResponse>;
  logout: () => Promise<void>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface PersistedSession {
  accessToken: string;
  refreshToken: string;
  storageMode: 'postgres' | 'memory_dev';
  user: AuthUser;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<PersistedSession | null>(null);
  const [ready, setReady] = useState(false);
  const sessionRef = useRef<PersistedSession | null>(null);
  const authEpochRef = useRef(0);
  const refreshInFlightRef = useRef<Promise<AuthSessionResponse> | null>(null);

  const persist = useCallback((next: PersistedSession | null, bumpEpoch = false) => {
    if (bumpEpoch) {
      authEpochRef.current += 1;
      refreshInFlightRef.current = null;
    }
    sessionRef.current = next;
    setSession(next);
    if (typeof window === 'undefined') return;
    if (next) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const isValidSession = (val: unknown): val is PersistedSession => {
    if (!val || typeof val !== 'object') return false;
    const s = val as Record<string, unknown>;
    if (typeof s.accessToken !== 'string' || typeof s.refreshToken !== 'string') return false;
    if (!s.user || typeof s.user !== 'object') return false;
    const u = s.user as Record<string, unknown>;
    return typeof u.id === 'string' && typeof u.fullName === 'string';
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (isValidSession(parsed)) {
          sessionRef.current = parsed;
          setSession(parsed);
        } else {
          window.localStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    } finally {
      setReady(true);
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== STORAGE_KEY) return;
      authEpochRef.current += 1;
      if (!ev.newValue) {
        sessionRef.current = null;
        setSession(null);
        return;
      }
      try {
        const parsed = JSON.parse(ev.newValue) as unknown;
        if (isValidSession(parsed)) {
          sessionRef.current = parsed;
          setSession(parsed);
        }
      } catch {
        // ignore malformed cross-tab value
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const parseError = async (res: Response): Promise<string> => {
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) return body.message.join(', ');
      return body.message ?? `Request failed (${res.status})`;
    } catch {
      return `Request failed (${res.status})`;
    }
  };

  const authPost = useCallback(
    async (path: string, body: unknown, withCredentials = false): Promise<Response> => {
      try {
        return await fetch(`${API_BASE}${path}`, {
          method: 'POST',
          ...(withCredentials ? { credentials: 'include' as const } : {}),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(45000),
        });
      } catch (err) {
        if ((err as { name?: string })?.name === 'TimeoutError') {
          throw new Error('Server is waking up — please wait 15 seconds and tap again.');
        }
        throw new Error(
          'Could not reach the RoomLelo API. Please check your connection or try again in a moment.',
        );
      }
    },
    [],
  );

  const sendOtp = useCallback(
    async (phoneE164: string): Promise<SendOtpResponse> => {
      const res = await authPost('/api/v1/auth/otp/send', { phoneE164 });
      if (!res.ok) throw new Error(await parseError(res));
      return (await res.json()) as SendOtpResponse;
    },
    [authPost],
  );

  const sendEmailOtp = useCallback(
    async (email: string): Promise<SendEmailOtpResponse> => {
      const res = await authPost('/api/v1/auth/email-otp/send', { email });
      if (!res.ok) throw new Error(await parseError(res));
      return (await res.json()) as SendEmailOtpResponse;
    },
    [authPost],
  );

  const verifyEmailOtp = useCallback(
    async (input: {
      email: string;
      otp: string;
      fullName?: string;
      consents?: Array<{ purpose: ConsentPurpose; policyVersion: string; granted: boolean }>;
    }): Promise<AuthSessionResponse> => {
      const res = await authPost('/api/v1/auth/email-otp/verify', input, true);
      if (!res.ok) throw new Error(await parseError(res));
      const data = (await res.json()) as AuthSessionResponse;
      persist({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        storageMode: data.storageMode,
        user: data.user,
      }, true);
      return data;
    },
    [authPost, persist],
  );

  const loginWithGoogle = useCallback(
    async (
      credential: string,
      consents?: Array<{ purpose: ConsentPurpose; policyVersion: string; granted: boolean }>,
    ): Promise<AuthSessionResponse> => {
      const res = await authPost('/api/v1/auth/google', { credential, consents }, true);
      if (!res.ok) throw new Error(await parseError(res));
      const data = (await res.json()) as AuthSessionResponse;
      persist({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        storageMode: data.storageMode,
        user: data.user,
      }, true);
      return data;
    },
    [authPost, persist],
  );

  const verifyOtp = useCallback(
    async (input: {
      phoneE164: string;
      otp: string;
      fullName?: string;
      consents?: Array<{ purpose: ConsentPurpose; policyVersion: string; granted: boolean }>;
    }): Promise<AuthSessionResponse> => {
      const res = await authPost('/api/v1/auth/otp/verify', input, true);
      if (!res.ok) throw new Error(await parseError(res));
      const data = (await res.json()) as AuthSessionResponse;
      persist({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        storageMode: data.storageMode,
        user: data.user,
      }, true);
      return data;
    },
    [authPost, persist],
  );

  const rotateWithToken = useCallback(
    async (token: string): Promise<AuthSessionResponse> => {
      // Deduplicate concurrent 401 refreshes so parallel requests never trigger reuse revocation
      if (refreshInFlightRef.current) {
        return refreshInFlightRef.current;
      }
      const startEpoch = authEpochRef.current;
      const pending = (async () => {
        const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: token }),
        });
        if (!res.ok) {
          // Only sign out if the same auth epoch is still active and server rejected token
          if ((res.status === 401 || res.status === 403) && authEpochRef.current === startEpoch) {
            persist(null, true);
          }
          throw new Error(await parseError(res));
        }
        const data = (await res.json()) as AuthSessionResponse;
        // Guard against resurrecting a signed-out session or overwriting a newer sign-in
        if (authEpochRef.current === startEpoch) {
          persist({
            accessToken: data.accessToken,
            refreshToken: data.refreshToken,
            storageMode: data.storageMode,
            user: data.user,
          });
        }
        return data;
      })();
      refreshInFlightRef.current = pending;
      try {
        return await pending;
      } finally {
        refreshInFlightRef.current = null;
      }
    },
    [persist],
  );

  const rotateRefreshToken = useCallback(async () => {
    const rt = sessionRef.current?.refreshToken;
    if (!rt) throw new Error('No active session');
    return rotateWithToken(rt);
  }, [rotateWithToken]);

  const apiFetch = useCallback(
    async (path: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      const current = sessionRef.current;
      const sentAccessToken = current?.accessToken ?? null;
      if (sentAccessToken) {
        headers.set('Authorization', `Bearer ${sentAccessToken}`);
      }
      const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
      if (init.body && !isFormData && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const res = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
      const isPublicAuthPath =
        path.startsWith('/api/v1/auth/otp/') ||
        path.startsWith('/api/v1/auth/email-otp/') ||
        path === '/api/v1/auth/google' ||
        path === '/api/v1/auth/refresh' ||
        path === '/api/v1/auth/logout';
      if (res.status !== 401 || !current?.refreshToken || isPublicAuthPath) {
        return res;
      }

      // If another request already rotated the session while this request was in flight,
      // retry directly with the latest access token instead of reusing the stale refresh token.
      const latest = sessionRef.current;
      if (latest?.accessToken && latest.accessToken !== sentAccessToken) {
        headers.set('Authorization', `Bearer ${latest.accessToken}`);
        return fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
      }
      if (!latest?.refreshToken) {
        return res;
      }

      // Silent refresh rotation on 401
      const refreshed = await rotateWithToken(latest.refreshToken);
      headers.set('Authorization', `Bearer ${refreshed.accessToken}`);
      return fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
    },
    [rotateWithToken],
  );

  const switchRole = useCallback(
    async (role: UserRole, enableIfMissing = false): Promise<AuthSessionResponse> => {
      const startEpoch = authEpochRef.current;
      const res = await apiFetch('/api/v1/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role, enableIfMissing }),
      });
      if (!res.ok) throw new Error(await parseError(res));
      const data = (await res.json()) as AuthSessionResponse;
      if (authEpochRef.current === startEpoch) {
        persist({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          storageMode: data.storageMode,
          user: data.user,
        });
      }
      return data;
    },
    [apiFetch, persist],
  );

  const logout = useCallback(async () => {
    const rt = sessionRef.current?.refreshToken;
    // Clear local session & bump epoch immediately so any in-flight refresh cannot resurrect it
    persist(null, true);
    await fetch(`${API_BASE}/api/v1/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rt ? { refreshToken: rt } : {}),
    }).catch(() => undefined);
  }, [persist]);

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        accessToken: session?.accessToken ?? null,
        refreshToken: session?.refreshToken ?? null,
        storageMode: session?.storageMode ?? null,
        ready,
        sendOtp,
        verifyOtp,
        sendEmailOtp,
        verifyEmailOtp,
        loginWithGoogle,
        switchRole,
        rotateRefreshToken,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
