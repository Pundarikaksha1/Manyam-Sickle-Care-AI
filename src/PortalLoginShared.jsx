import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Fingerprint, Headset, Home, ShieldCheck } from 'lucide-react';
import { StitchLogoMark } from './Brand';
import { LanguageSelect, useI18n } from './i18n';
import { Modal } from './community/shared';
import './stitch-login.css';

export function PortalBrand({ className = 'portal-brand', emblemClass = 'portal-brand-emblem' }) {
  const { tr } = useI18n();
  return (
    <Link to="/" className={className} aria-label="Manyam SickleCare AI">
      <span className={emblemClass}>
        <StitchLogoMark inverted size={36} />
      </span>
      <span>
        Manyam<strong>SickleCare AI</strong>
        <small>{tr('Alluri Sitarama Raju District · Govt. of AP')}</small>
      </span>
    </Link>
  );
}

export function PortalRoleLinks({ role, roles, className = 'portal-links' }) {
  const { tr } = useI18n();
  const location = useLocation();
  return (
    <div className={className}>
      <nav className="login-role-switcher" aria-label={tr('Choose a different role')}>
        {roles.map(option => (
          <Link
            key={option.id}
            to={'/login/' + option.id}
            state={location.state}
            className={role.id === option.id ? 'active' : ''}
            aria-current={role.id === option.id ? 'page' : undefined}
            aria-label={tr(option.name) + ' ' + tr('login')}
            title={tr(option.name)}
          >
            <option.icon size={15} />
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function PortalHelpModal({ help, onClose }) {
  const { tr } = useI18n();
  if (!help) return null;
  const title = help === 'passkey' ? 'Passkey sign-in' : help === 'password' ? 'Password assistance' : 'Login support';
  return (
    <Modal title={title} onClose={onClose}>
      <div className="portal-help-content">
        {help === 'passkey' ? <Fingerprint size={38} /> : <Headset size={34} />}
        <p>{tr('Contact your system administrator for password assistance or account access.')}</p>
      </div>
    </Modal>
  );
}

export function StitchStaffLoginView({ role, roles, form, emailLabel = 'Username or registered mobile number', placeholder = 'e.g. anm.paderu or staff@manyam.gov.in' }) {
  const { tr } = useI18n();
  const location = useLocation();
  const [help, setHelp] = useState(null);

  return (
    <div className="st-login-shell" data-role={role.id}>
      <aside className="st-login-brand-panel">
        <div className="st-login-brand-top">
          <Link to="/" className="st-login-brand-link" aria-label="Manyam SickleCare AI">
            <StitchLogoMark inverted size={36} />
            <span className="st-login-brand-copy">
              <strong>Manyam SickleCare AI</strong>
              <small>{tr('Alluri Sitarama Raju District · Govt. of AP')}</small>
            </span>
          </Link>
        </div>

        <div className="st-login-hero">
          <div className="st-login-illustration">
            <img
              src="/stitch/clinical-team-illustration.png"
              alt={tr('Community health worker, laboratory technician, and doctor connected through Manyam SickleCare AI')}
            />
          </div>
          <div>
            <h1>{tr('Connected Healthcare. Better Community Screening.')}</h1>
            <p>{tr('Unified clinical coordination for ASHA outreach, authorized sample collection, PHC laboratory triage, and medical officer follow-up.')}</p>
          </div>
        </div>

        <div className="st-login-roles-meta">
          <span>{tr('Server-verified role routing upon authentication:')}</span>
          <p>{tr('ASHA Worker · Sample Collector · Laboratory Technician · Doctor · PHC Medical Officer · Administrator')}</p>
        </div>
      </aside>

      <main className="st-login-form-panel">
        <div className="st-login-topbar">
          <Link to="/" className="st-login-home-link">
            <Home size={15} aria-hidden="true" />
            <span>{tr('Home')}</span>
          </Link>
          <LanguageSelect />
        </div>

        <div className="st-login-card-wrap">
          <section className="st-login-card">
            <header className="st-login-card-head">
              <h2>{tr('Welcome back')}</h2>
              <p>{tr('Sign in with your authorized district staff credentials.')}</p>
            </header>

            <form onSubmit={form.submit} className="st-login-form">
              <div className="st-login-field">
                <label htmlFor={`st-login-user-${role.id}`}>{tr(emailLabel)}</label>
                <div className="st-login-input-wrap">
                  <input
                    id={`st-login-user-${role.id}`}
                    name="username"
                    type="text"
                    autoComplete="username"
                    placeholder={tr(placeholder)}
                    value={form.email}
                    required
                    disabled={form.disabled}
                    onChange={event => form.setEmail(event.target.value)}
                  />
                </div>
              </div>

              <div className="st-login-field">
                <label htmlFor={`st-login-pass-${role.id}`}>{tr('Password')}</label>
                <div className="st-login-input-wrap">
                  <input
                    id={`st-login-pass-${role.id}`}
                    name="password"
                    type={form.visible ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder={tr('Enter your password')}
                    value={form.password}
                    required
                    disabled={form.disabled}
                    onChange={event => form.setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    className="st-login-eye"
                    disabled={form.disabled}
                    onClick={() => form.setVisible(!form.visible)}
                    aria-label={tr(form.visible ? 'Hide password' : 'Show password')}
                  >
                    {form.visible ? <Eye size={18} /> : <EyeOff size={18} />}
                  </button>
                </div>
              </div>

              <div className="st-login-row">
                <label className="st-login-remember">
                  <input
                    type="checkbox"
                    checked={form.remember}
                    onChange={form.changeRemember}
                  />
                  <span>{tr('Remember username')}</span>
                </label>
                <button
                  type="button"
                  className="st-login-forgot"
                  onClick={() => setHelp('password')}
                >
                  {tr('Forgot Password?')}
                </button>
              </div>

              {form.error && <p className="login-error" role="alert">{tr(form.error)}</p>}
              {form.retrySignOut && (
                <button type="button" className="btn secondary" onClick={form.retrySignOut}>
                  {tr('Retry sign-out')}
                </button>
              )}

              <button
                type="submit"
                className="st-login-submit"
                disabled={form.disabled}
                aria-label={tr('Sign in as ') + tr(role.name.toLowerCase())}
              >
                <span role="status">{tr(form.loading ? form.progress : 'Login')}</span>
              </button>
            </form>

            <div className="st-login-note">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>{tr('Role & permissions are verified by the backend after authentication. Users are routed only to their authorized dashboard.')}</span>
            </div>
          </section>

          <div className="st-login-role-box">
            <div className="st-login-role-box-head">
              <span>{tr('Selected portal')}: {tr(role.name)}</span>
              <button
                type="button"
                className="st-login-support-btn"
                onClick={() => setHelp('support')}
              >
                <Headset size={14} aria-hidden="true" />
                {tr('Support')}
              </button>
            </div>
            <nav className="st-login-role-pills" aria-label={tr('Choose a different role')}>
              {roles.map(option => (
                <Link
                  key={option.id}
                  to={'/login/' + option.id}
                  state={location.state}
                  className={role.id === option.id ? 'active' : ''}
                  aria-current={role.id === option.id ? 'page' : undefined}
                  aria-label={tr(option.name) + ' ' + tr('login')}
                >
                  <option.icon size={13} aria-hidden="true" />
                  <span>{tr(option.name)}</span>
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </main>

      <PortalHelpModal help={help} onClose={() => setHelp(null)} />
    </div>
  );
}
