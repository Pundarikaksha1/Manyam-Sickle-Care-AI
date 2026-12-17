import React, { createContext, useContext, useState } from 'react';

export const ADMIN_ROLE = 'admin';
const AuthContext = createContext(null);
const sessionKey = 'manyam-local-demo-session';
const accounts = {
  asha: { username: 'ashaworker@ytc', password: 'Ashaworker@ytc', staffId: 'ASHA-001', fullName: 'ASHA Worker' },
  lab: { username: 'laboratory@ytc', password: 'Laboratoy@ytc', staffId: 'LAB-001', fullName: 'Lab Technician' },
  doctor: { username: 'doctor@ytc', password: 'Doctor@ytc', staffId: 'DOC-001', fullName: 'Doctor' },
  admin: { username: 'admin@ytc', password: 'Admin@ytc', staffId: 'ADM-001', fullName: 'Administrator' },
  phc: { username: 'phcmedicalofficer@ytc', password: 'Phcmedicalofficer@ytc', staffId: 'PHC-001', fullName: 'PHC Medical Officer' }
};

function readSession() {
  try {
    const value = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
    const account = accounts[value?.roleId];
    if (!account || value.username !== account.username || value.expiresAt <= Date.now()) {
      sessionStorage.removeItem(sessionKey);
      return null;
    }
    return { ...account, roleId: value.roleId, email: account.username, expiresAt: value.expiresAt, token: value.token || null };
  } catch {
    return null;
  }
}

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  async function signIn(roleId, username, password) {
    setSigningIn(true);
    setAuthError('');
    await new Promise(resolve => setTimeout(resolve, 350));
    const account = accounts[roleId];
    if (!account || username.trim() !== account.username || password !== account.password) {
      setAuthError('Check your username and password, then try again.');
      setSigningIn(false);
      return false;
    }
    let backendToken = null;
    try {
      const base = (import.meta.env.VITE_MANYAM_AI_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
      const resp = await fetch(`${base}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        backendToken = data.token || null;
      }
    } catch {
      // Offline / frontend-only mode continues gracefully
    }
    const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
    try {
      sessionStorage.setItem(sessionKey, JSON.stringify({ roleId, username: account.username, expiresAt, token: backendToken }));
    } catch {
      setAuthError('Browser session storage is unavailable. Enable it and try again.');
      setSigningIn(false);
      return false;
    }
    setSession({ ...account, roleId, email: account.username, expiresAt, token: backendToken });
    setSigningIn(false);
    return true;
  }

  function signOut() {
    if (session?.token) {
      const base = (import.meta.env.VITE_MANYAM_AI_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
      fetch(`${base}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      }).catch(() => {});
    }
    try { sessionStorage.removeItem(sessionKey); } catch {}
    setSession(null);
    setAuthError('');
  }

  return <AuthContext.Provider value={{ session, loading: signingIn, signingIn, signingOut: false,
    signOutPending: false, authError, clearAuthError: () => setAuthError(''), signInAvailable: true, signIn, signOut }}>{children}</AuthContext.Provider>;
}
