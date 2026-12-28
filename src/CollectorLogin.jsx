import React, { useState } from 'react';
import { ArrowRight, ChevronDown, ClipboardCheck, Headset, PackageCheck, QrCode, ShieldCheck, TestTube2 } from 'lucide-react';
import { LanguageSelect, useI18n } from './i18n';
import { PortalBrand, PortalHelpModal, PortalRoleLinks } from './PortalLoginShared';
import { StaffCredentials, StaffLoginFeedback } from './StaffLogin';
import './collector-login.css';

function CollectorEmblem() {
  return (
    <svg className="collector-emblem" viewBox="0 0 180 110" aria-hidden="true">
      <rect x="40" y="16" width="100" height="78" rx="16" fill="#ecfdf5" stroke="#166534" strokeWidth="2.5" />
      <rect x="74" y="28" width="32" height="54" rx="10" fill="#14532d" />
      <rect x="80" y="42" width="20" height="28" rx="4" fill="#dc2626" opacity="0.9" />
      <path d="M70 28h40" stroke="#166534" strokeWidth="5" strokeLinecap="round" />
      <circle cx="90" cy="55" r="4" fill="#ffffff" />
    </svg>
  );
}

export default function CollectorLogin({ role, roles, form }) {
  const { tr } = useI18n();
  const [help, setHelp] = useState(null);
  const features = [
    [ClipboardCheck, 'Verify Assigned Patients & Consent'],
    [TestTube2, 'Record Guided Sample Collection'],
    [QrCode, 'Generate Non-PII Sample ID & QR'],
    [PackageCheck, 'Auditable Laboratory Handover'],
  ];

  return (
    <div className="role-login collector-portal" data-role="collector" style={{ '--role-accent': role.color }}>
      <aside className="collector-story">
        <div className="collector-story-inner">
          <div className="collector-gov-badge">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{tr('MANYAM DISTRICT HEALTH MISSION · CHAIN OF CUSTODY')}</span>
          </div>
          <h2>
            {tr('Safe Collection.')}
            <strong>{tr('Trusted Custody.')}</strong>
          </h2>
          <p>{tr('Dedicated field sample collection portal ensuring patient consent verification, sterile tracking, and verified laboratory handoff.')}</p>
          <ul>
            {features.map(([Icon, label]) => (
              <li key={label}>
                <span><Icon size={19} aria-hidden="true" /></span>
                {tr(label)}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <header className="collector-header">
        <PortalBrand className="collector-brand" emblemClass="collector-brand-emblem" />
        <span className="collector-header-rule" />
        <div>
          <strong>{tr('Sample Collector Portal')}</strong>
          <span>{tr('District Screening Custody System')}</span>
        </div>
      </header>

      <div className="collector-language">
        <LanguageSelect />
        <ChevronDown size={14} className="collector-language-chevron" aria-hidden="true" />
      </div>

      <main className="collector-auth-area">
        <section className="collector-login-card">
          <CollectorEmblem />
          <h1 aria-label={tr(role.name) + ' ' + tr('login')}>{tr('Sample Collector Sign In')}</h1>
          <p className="collector-login-subtitle"><span />{tr('Authorized field collection access only')}<span /></p>

          <form onSubmit={form.submit} className="collector-login-form">
            <StaffCredentials form={form} prefix="collector" emailLabel="Collector username" />
            <div className="collector-form-options">
              <label>
                <input type="checkbox" checked={form.remember} onChange={form.changeRemember} />
                {tr('Remember username')}
              </label>
              <button type="button" onClick={() => setHelp('password')}>{tr('Forgot password?')}</button>
            </div>

            <StaffLoginFeedback form={form} />

            <button
              className="login-submit collector-submit"
              type="submit"
              disabled={form.disabled}
              aria-label={tr('Sign in as ') + tr(role.name.toLowerCase())}
            >
              <span role="status">{tr(form.loading ? form.progress : 'Sign in to Collector Portal')}</span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>

          <button type="button" className="collector-support" onClick={() => setHelp('support')}>
            <Headset size={16} aria-hidden="true" />
            {tr('Contact District Coordinator')}
          </button>
        </section>

        <PortalRoleLinks role={role} roles={roles} className="collector-portal-links" />
      </main>

      <PortalHelpModal help={help} onClose={() => setHelp(null)} />
    </div>
  );
}
