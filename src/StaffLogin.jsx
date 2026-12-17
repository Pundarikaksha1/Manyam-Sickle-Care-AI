import React, { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react';
import { useI18n } from './i18n';

function rememberedEmail(key) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

export default function StaffLogin({ Portal, role, roles, auth, destination }) {
  const rememberKey = `manyam-${role.id}-email`;
  const [email, setEmail] = useState(() => rememberedEmail(rememberKey));
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [remember, setRemember] = useState(() => Boolean(rememberedEmail(rememberKey)));
  const submitted = useRef(false);
  const verifiedEmail = auth.session?.email;

  useEffect(() => {
    if (submitted.current && verifiedEmail && remember) {
      try { localStorage.setItem(rememberKey, verifiedEmail); } catch {}
    }
  }, [verifiedEmail, remember, rememberKey]);

  const disabled = auth.loading || auth.signOutPending || !auth.signInAvailable;
  const progress = auth.signingOut ? 'Signing out…' : submitted.current ? 'Signing in…' : 'Verifying your session…';

  function submit(event) {
    event.preventDefault();
    if (disabled) return;
    submitted.current = true;
    void auth.signIn(role.id, email, password);
    setVisible(false);
  }

  function updateEmail(value) {
    auth.clearAuthError();
    setEmail(value);
  }

  function updatePassword(value) {
    auth.clearAuthError();
    setPassword(value);
  }

  function changeRemember(event) {
    const checked = event.target.checked;
    setRemember(checked);
    if (!checked) {
      try { localStorage.removeItem(rememberKey); } catch {}
    }
  }

  if (auth.session) return <Navigate to={destination} replace />;
  const form = {
    disabled, loading: auth.loading, progress, submit,
    email, setEmail: updateEmail, password, setPassword: updatePassword, visible, setVisible, remember, changeRemember,
    error: auth.authError, retrySignOut: auth.signOutPending && !auth.signingOut ? auth.signOut : null
  };
  return <>
    <Portal role={role} roles={roles} form={form} />
  </>;
}

export function StaffCredentials({ form, prefix, emailLabel }) {
  const { tr } = useI18n();
  return <>
    <label className={prefix + '-input'}>
      <span className={prefix + '-sr-only'}>{tr(emailLabel)}</span>
      <UserRound size={21} />
      <input name="username" type="text" autoComplete="username" placeholder={tr(emailLabel)} value={form.email}
        required disabled={form.disabled} onChange={event => form.setEmail(event.target.value)} />
    </label>
    <label className={prefix + '-input ' + prefix + '-password'}>
      <span className={prefix + '-sr-only'}>{tr('Password')}</span>
      <LockKeyhole size={20} />
      <input name="password" autoComplete="current-password" type={form.visible ? 'text' : 'password'}
        placeholder={tr('Password')} value={form.password} required disabled={form.disabled}
        onChange={event => form.setPassword(event.target.value)} />
      <button type="button" disabled={form.disabled} onClick={() => form.setVisible(!form.visible)}
        aria-label={tr(form.visible ? 'Hide password' : 'Show password')}>
        {form.visible ? <Eye size={19} /> : <EyeOff size={19} />}
      </button>
    </label>
  </>;
}

export function StaffLoginFeedback({ form }) {
  const { tr } = useI18n();
  return <>
    {form.error && <p className="login-error" role="alert">{tr(form.error)}</p>}
    {form.retrySignOut && <button type="button" className="btn secondary" onClick={form.retrySignOut}>{tr('Retry sign-out')}</button>}
  </>;
}
