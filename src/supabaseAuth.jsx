import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchJsonWithTimeout, isAbortOrTimeoutError } from './apiBase';

export const ADMIN_ROLE = 'admin';
const AuthContext = createContext(null);
const TOKEN_KEY = 'manyam-backend-session-token';

export function useAuth() {
  return useContext(AuthContext);
}

async function request(path, options = {}, timeoutMs = 15000) {
  let response;
  let body;
  try {
    ({ response, data: body } = await fetchJsonWithTimeout(path, options, timeoutMs));
  } catch (error) {
    if (isAbortOrTimeoutError(error)) {
      throw new Error('The sign-in server timed out. Check that the backend is running and retry.');
    }
    throw new Error('The sign-in service is unavailable. Check that the backend is running.');
  }
  if (!response.ok) {
    if (response.status === 401) throw new Error('Check your staff username and password, then try again.');
    throw new Error(body.detail || 'The sign-in service is unavailable. Check that the backend is running.');
  }
  return body;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState('');

  const completeSession = useCallback((token, user, expiresAt) => {
    setSession({
      roleId: user.role,
      fullName: user.full_name,
      staffId: user.staff_id,
      email: user.username,
      expiresAt: expiresAt ? Date.parse(expiresAt) : Date.now() + 8 * 60 * 60 * 1000,
      token,
      userId: user.user_id,
    });
    setAuthError('');
    setLoading(false);
  }, []);

  const refreshBackendSession = useCallback(async () => {
    let token = session?.token || '';
    if (!token) {
      try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { /* Storage may be unavailable. */ }
    }
    if (!token) return null;
    try {
      const { user } = await request('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } }, 10000);
      if (user) {
        completeSession(token, user);
        return token;
      }
    } catch {
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be unavailable. */ }
      setSession(null);
    }
    return null;
  }, [session?.token, completeSession]);

  useEffect(() => {
    let active = true;
    let token = '';
    try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { /* Storage may be unavailable. */ }
    if (!token) {
      fetchJsonWithTimeout('/health', { cache: 'no-store' }, 5000).catch(() => {});
      setLoading(false);
      return () => { active = false; };
    }
    request('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then(({ user }) => { if (active) completeSession(token, user); })
      .catch(() => {
        try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be unavailable. */ }
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [completeSession]);

  async function signIn(roleId, username, password) {
    setSigningIn(true);
    setAuthError('');
    try {
      const result = await request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (!result.token || !result.user || result.user.role !== roleId) {
        if (result.token) {
          void request('/api/v1/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${result.token}` } }).catch(() => {});
        }
        throw new Error('This account does not have an active profile for this role.');
      }
      try { localStorage.setItem(TOKEN_KEY, result.token); } catch { /* Session remains active for this page load. */ }
      completeSession(result.token, result.user, result.expires_at);
      return true;
    } catch (error) {
      setAuthError(error.message || 'Sign-in failed. Try again.');
      return false;
    } finally {
      setSigningIn(false);
    }
  }

  async function signOut() {
    const token = session?.token;
    setSigningOut(true);
    try {
      if (token) await request('/api/v1/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    } catch {
      setAuthError('The backend could not confirm session revocation. The local session was cleared.');
    } finally {
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be unavailable. */ }
      setSession(null);
      setSigningOut(false);
    }
  }

  return <AuthContext.Provider value={{ session, loading: loading || signingIn, signingIn, signingOut,
    signOutPending: false, authError, clearAuthError: () => setAuthError(''), signInAvailable: true,
    signIn, signOut, refreshBackendSession, mfa: null, revealMfaSetup: async () => false, verifyMfa: async () => false, cancelMfa: async () => false }}>
    {children}
  </AuthContext.Provider>;
}
