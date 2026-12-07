import React, { useState } from 'react';
import { ArrowRight, CalendarDays, ChevronDown, ClipboardList, Eye, EyeOff, Fingerprint, Headset, LockKeyhole, MapPin, UserRound, Users } from 'lucide-react';
import { LanguageSelect, useI18n } from './i18n';
import { PortalBrand, PortalHelpModal, PortalRoleLinks, readRememberedIdentity, saveRememberedIdentity } from './PortalLoginShared';
import './phc-login.css';

export const PHC_REMEMBER_KEY = 'manyam-phc-login-name';
export function rememberedPhcIdentity() { return readRememberedIdentity(PHC_REMEMBER_KEY); }

function PhcEmblem() {
  return <svg className="phc-centre-emblem" viewBox="0 0 180 120" aria-hidden="true">
    <defs>
      <linearGradient id="phc-emblem-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#0ea5e9" />
        <stop offset="100%" stopColor="#075985" />
      </linearGradient>
    </defs>
    <g fill="#7dd3fc">
      <path d="M52 94c-14-10-20-26-18-45 6 7 11 16 14 27 2 7 3 13 4 18Z" />
      <path d="M40 76c-12-12-14-28-8-44 6 9 9 19 10 29 0 6-1 11-2 15Z" opacity=".85" />
      <path d="M128 94c14-10 20-26 18-45-6 7-11 16-14 27-2 7-3 13-4 18Z" />
      <path d="M140 76c12-12 14-28 8-44-6 9-9 19-10 29 0 6 1 11 2 15Z" opacity=".85" />
    </g>
    <rect x="60" y="34" width="60" height="58" rx="8" fill="url(#phc-emblem-grad)" stroke="#ffffff" strokeWidth="2.5" />
    <path d="M54 38 90 16l36 22" fill="none" stroke="#075985" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M86 46h8v10h10v8H94v10h-8V64H76v-8h10Z" fill="#ffffff" />
    <rect x="81" y="80" width="18" height="12" rx="2" fill="#bae6fd" />
  </svg>;
}

export default function PhcLogin({ role, roles, identity, password, visible, error, onIdentity, onPassword, onVisible, onSubmit, onFill }) {
  const { tr } = useI18n();
  const [remember, setRemember] = useState(() => Boolean(rememberedPhcIdentity()));
  const [help, setHelp] = useState(null);
  const submit = event => {
    const success = onSubmit(event);
    if (success) saveRememberedIdentity(PHC_REMEMBER_KEY, identity, remember);
  };
  const features = [
    [MapPin, 'Village Coverage'],
    [Users, 'ASHA Coordination'],
    [ClipboardList, 'Referral Tracking'],
    [CalendarDays, 'Outreach Camps'],
  ];
  return <div className="role-login phc-portal" data-role="phc" style={{ '--role-accent': role.color }}>
    <svg width="0" height="0" className="phc-svg-defs" aria-hidden="true">
      <defs>
        <clipPath id="phc-scene-clip" clipPathUnits="objectBoundingBox">
          <path d="M0 0H1C.94 .18 .89 .36 .86 .56C.84 .76 .82 .90 .79 1H0Z" />
        </clipPath>
      </defs>
    </svg>

    <aside className="login-story phc-scene scene-phc">
      <img className="phc-scene-photo" src="/login/doctor-clinic.jpg" alt="" fetchPriority="high" />
      <div className="phc-scene-shade" />
      <div className="phc-story-copy">
        <h2>{tr('Healthy Communities,')}<strong>{tr('Coordinated Care')}</strong></h2>
        <p>{tr('Empowering PHC Medical Officers to guide village health')}</p>
        <ul>
          {features.map(([Icon, label]) => <li key={label}>
            <span><Icon size={20} /></span>
            {tr(label)}
          </li>)}
        </ul>
      </div>
    </aside>

    <header className="phc-header">
      <PortalBrand className="phc-brand" emblemClass="phc-brand-emblem" />
      <span className="phc-header-rule" />
      <div><strong>{tr('Community Health')}</strong><span>{tr('Management System')}</span></div>
    </header>

    <div className="phc-language">
      <LanguageSelect />
      <ChevronDown size={14} className="phc-language-chevron" aria-hidden="true" />
    </div>

    <div className="phc-bottom-decor" aria-hidden="true">
      <svg className="phc-bottom-wave" viewBox="0 0 1440 160" preserveAspectRatio="none">
        <defs>
          <linearGradient id="phc-wave-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#075985" stopOpacity=".82" />
            <stop offset="50%" stopColor="#0284c7" stopOpacity=".68" />
            <stop offset="100%" stopColor="#bae6fd" stopOpacity=".4" />
          </linearGradient>
        </defs>
        <path d="M0 44C180 12 340 50 530 98C740 152 1010 88 1230 42C1330 20 1395 24 1440 36V160H0Z" fill="url(#phc-wave-grad)" opacity=".45" />
        <path d="M0 112C190 66 350 86 540 122C750 158 1020 102 1240 60C1340 40 1400 46 1440 58V160H0Z" fill="url(#phc-wave-grad)" />
      </svg>
    </div>

    <main className="login-form-side phc-auth-area">
      <section className="phc-login-card">
        <PhcEmblem />
        <h1 aria-label={tr(role.name) + tr(' login')}>{tr('PHC Medical Officer Portal')}</h1>
        <p className="phc-login-subtitle"><span />{tr('Secure access to primary health centre services')}<span /></p>

        <form onSubmit={submit} className="phc-login-form">
          <label className="phc-input">
            <span className="phc-sr-only">{tr('PHC ID / Email')}</span>
            <UserRound size={21} />
            <input name="identity" type="text" autoComplete="username" placeholder={tr('PHC ID / Email')} value={identity} required onChange={event => onIdentity(event.target.value)} />
          </label>

          <label className="phc-input phc-password">
            <span className="phc-sr-only">{tr('Password')}</span>
            <LockKeyhole size={20} />
            <input name="password" autoComplete="current-password" type={visible ? 'text' : 'password'} placeholder={tr('Password')} value={password} required onChange={event => onPassword(event.target.value)} />
            <button type="button" onClick={onVisible} aria-label={tr(visible ? 'Hide password' : 'Show password')}>
              {visible ? <Eye size={19} /> : <EyeOff size={19} />}
            </button>
          </label>

          <div className="phc-form-options">
            <label>
              <input type="checkbox" checked={remember} onChange={event => { setRemember(event.target.checked); if (!event.target.checked) saveRememberedIdentity(PHC_REMEMBER_KEY, '', false); }} />
              {tr('Remember me')}
            </label>
            <button type="button" onClick={() => setHelp('password')}>{tr('Forgot password?')}</button>
          </div>

          {error && <p className="login-error" role="alert">{tr(error)}</p>}

          <button className="login-submit phc-submit" type="submit" aria-label={tr('Sign in as ') + tr(role.name.toLowerCase())}>
            <span className="phc-submit-icon" aria-hidden="true"><ArrowRight size={17} /></span>
            <span>{tr('Secure Sign In')}</span>
          </button>
        </form>

        <div className="phc-or"><span />{tr('or')}<span /></div>

        <button type="button" className="phc-passkey" onClick={() => setHelp('passkey')}>
          <Fingerprint size={21} />
          {tr('Sign in with Passkey')}
        </button>

        <button type="button" className="phc-support" onClick={() => setHelp('support')}>
          <Headset size={17} />
          {tr('Contact Support')}
        </button>
      </section>

      <PortalRoleLinks role={role} roles={roles} onFill={onFill} className="phc-portal-links" />
    </main>

    <PortalHelpModal
      help={help}
      onClose={() => setHelp(null)}
      onFill={onFill}
      idLabel="PHC ID"
      idValue={role.phcId}
      emailLabel="Officer email"
      emailValue={role.identity}
      passwordValue={role.passwordHint}
      passkeyMessage="Passkey sign-in is not configured for this workspace. Use your officer email or PHC ID and password."
      passwordMessage="Password recovery is not connected. Use the workspace account below or contact your programme administrator."
      supportMessage="Use these workspace credentials to sign in. For access changes, contact your programme administrator."
      rememberNote="Remember me stores only your username on this device, never your password."
    />
  </div>;
}
