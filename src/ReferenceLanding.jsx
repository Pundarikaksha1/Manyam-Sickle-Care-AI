import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  Droplets,
  FlaskConical,
  LogIn,
  Menu,
  Microscope,
  QrCode,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { StitchLogoMark } from './Brand';
import { LanguageSelect, useI18n } from './i18n';
import './reference-landing.css';

const overviewItems = [
  {
    icon: Users,
    tone: 'navy',
    title: 'Community Screening Coordination',
    body: 'Structured offline-ready registration for ASHA and ANM field camps across tribal mandals.',
  },
  {
    icon: QrCode,
    tone: 'teal',
    title: 'Sample Tracking and Traceability',
    body: 'Unique screening IDs link blood samples from village collection points to PHC and CHC laboratories.',
  },
  {
    icon: Microscope,
    tone: 'navy',
    title: 'AI-Assisted Microscopy Screening',
    body: 'Automated smear image triage highlights priority samples to assist laboratory technicians—never as a standalone diagnosis.',
  },
  {
    icon: Stethoscope,
    tone: 'success',
    title: 'Doctor Review and Follow-up',
    body: 'Medical officers verify confirmatory HPLC results, authorize referrals, and track ongoing patient counseling.',
  },
];

const steps = [
  {
    num: '01',
    icon: UserPlus,
    tone: 'navy',
    title: 'Community Registration',
    body: 'ASHA/ANM logs participant details at village camp.',
  },
  {
    num: '02',
    icon: Droplets,
    tone: 'navy',
    title: 'Sample Collection',
    body: 'Point-of-care test and barcoded smear slide prepared.',
  },
  {
    num: '03',
    icon: FlaskConical,
    tone: 'navy',
    title: 'Laboratory Processing',
    body: 'PHC technician digitizes slide and logs solubility test.',
  },
  {
    num: '04',
    icon: Microscope,
    tone: 'teal',
    title: 'AI-Assisted Screening',
    body: 'Triage model flags potential HbSS/HbAS morphology for review.',
  },
  {
    num: '05',
    icon: Stethoscope,
    tone: 'navy',
    title: 'Doctor Review',
    body: 'Medical officer verifies confirmatory HPLC diagnosis.',
  },
  {
    num: '06',
    icon: CalendarCheck,
    tone: 'success',
    title: 'Follow-up',
    body: 'Counseling, status card issuance, and scheduled care.',
  },
];

const awarenessItems = [
  {
    title: 'What is sickle cell disease?',
    body: 'An inherited blood condition where red blood cells can become rigid and crescent-shaped, making it harder for blood to carry oxygen smoothly.',
  },
  {
    title: 'Why screening matters',
    body: 'A simple blood test helps identify both sickle cell disease and healthy trait carriers (HbAS) so families can make informed health decisions.',
  },
  {
    title: 'Importance of early identification',
    body: 'Early detection enables timely vaccinations, hydration guidance, and preventive medication that reduce painful crises and hospitalizations.',
  },
  {
    title: 'Where to seek healthcare support',
    body: 'Free screening, confirmatory testing, and genetic counseling are available at your nearest PHC, CHC, or the Paderu Area Hospital.',
  },
];

function AwarenessIllustration() {
  return (
    <svg
      className="st-awareness-svg"
      viewBox="0 0 420 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Illustration of normal and crescent-shaped blood cells next to a Primary Health Centre"
    >
      {/* Left: blood cell cluster */}
      <g>
        <circle cx="102" cy="90" r="16" fill="#087F8C" />
        <circle cx="142" cy="76" r="13" fill="#12304A" />
        <circle cx="72" cy="126" r="14" fill="#12304A" />
        <circle cx="164" cy="112" r="15" fill="#12304A" />
        <circle cx="64" cy="166" r="12" fill="#087F8C" />
        <circle cx="108" cy="184" r="13" fill="#12304A" />
        <circle cx="152" cy="164" r="16" fill="#087F8C" />
        <circle cx="184" cy="144" r="10" fill="#12304A" />
        <circle cx="80" cy="70" r="9" fill="#B6C9DA" />
        <circle cx="176" cy="78" r="7" fill="#B6C9DA" />
        <circle cx="136" cy="196" r="8" fill="#B6C9DA" />
        <circle cx="116" cy="132" r="34" fill="#FFFFFF" stroke="#DFE7EC" strokeWidth="1.5" />
        <path
          d="M119 111C107 111 98 120 98 132C98 144 107 153 119 153C124 153 128 151 131 148C121 148 113 140 113 130C113 122 119 115 127 113C125 112 122 111 119 111Z"
          fill="#12304A"
        />
      </g>
      {/* Right: minimalist PHC icon */}
      <g>
        <path d="M238 188H376" stroke="#12304A" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M286 188L310 144L334 188" fill="#CFF8FF" opacity="0.55" />
        <rect x="252" y="106" width="110" height="82" rx="6" fill="#FFFFFF" stroke="#12304A" strokeWidth="2.5" />
        <rect x="284" y="76" width="46" height="32" rx="4" fill="#FFFFFF" stroke="#12304A" strokeWidth="2.5" />
        <path d="M307 84V100M299 92H315" stroke="#087F8C" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="266" y="122" width="18" height="16" rx="2" fill="#E9F1FF" stroke="#12304A" strokeWidth="2" />
        <rect x="298" y="122" width="18" height="16" rx="2" fill="#E9F1FF" stroke="#12304A" strokeWidth="2" />
        <rect x="330" y="122" width="18" height="16" rx="2" fill="#E9F1FF" stroke="#12304A" strokeWidth="2" />
        <rect x="292" y="150" width="30" height="38" rx="3" fill="#087F8C" fillOpacity="0.16" stroke="#12304A" strokeWidth="2.2" />
        <path d="M307 150V188" stroke="#12304A" strokeWidth="2" />
        <rect x="266" y="154" width="16" height="14" rx="2" fill="#E9F1FF" stroke="#12304A" strokeWidth="1.8" />
        <rect x="332" y="154" width="16" height="14" rx="2" fill="#E9F1FF" stroke="#12304A" strokeWidth="1.8" />
      </g>
    </svg>
  );
}

export default function ReferenceLanding() {
  const { lang, tr } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);

  const scrollTo = id => {
    setMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="st-landing" data-language={lang}>
      <header className="st-land-header">
        <div className="st-land-header-inner">
          <Link to="/" className="st-land-brand" aria-label="Manyam SickleCare AI">
            <StitchLogoMark size={34} />
            <span className="st-land-brand-copy">
              <strong>Manyam SickleCare AI</strong>
              <small>{tr('ASR District Public Health')}</small>
            </span>
          </Link>

          <nav className={`st-land-nav${menuOpen ? ' is-open' : ''}`} aria-label={tr('Public navigation')}>
            <a href="#home" onClick={e => { e.preventDefault(); scrollTo('home'); }}>{tr('Home')}</a>
            <a href="#about" onClick={e => { e.preventDefault(); scrollTo('about'); }}>{tr('About')}</a>
            <a href="#how-it-works" onClick={e => { e.preventDefault(); scrollTo('how-it-works'); }}>{tr('How It Works')}</a>
            <a href="#awareness" onClick={e => { e.preventDefault(); scrollTo('awareness'); }}>{tr('Awareness')}</a>
            <a href="#contact" onClick={e => { e.preventDefault(); scrollTo('contact'); }}>{tr('Contact')}</a>
          </nav>

          <div className="st-land-actions">
            <div className="st-land-lang">
              <LanguageSelect />
            </div>
            <Link to="/login" className="st-land-login-btn">
              {tr('Login')}
            </Link>
            <button
              type="button"
              className="st-land-menu-btn"
              onClick={() => setMenuOpen(v => !v)}
              aria-label={tr(menuOpen ? 'Close main menu' : 'Open main menu')}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section id="home" className="st-hero">
          <div className="st-land-container st-hero-grid">
            <div className="st-hero-copy">
              <span className="st-hero-pill">
                <i aria-hidden="true" />
                {tr('Alluri Sitarama Raju District · Andhra Pradesh')}
              </span>
              <h1>{tr('Bringing Smarter Sickle Cell Screening Closer to Every Community')}</h1>
              <p className="st-hero-lead">
                {tr('An integrated digital platform supporting community-level screening coordination, laboratory workflows, AI-assisted image analysis and healthcare follow-up.')}
              </p>
              <div className="st-hero-ctas">
                <Link to="/login" className="st-btn-primary st-hero-btn">
                  <LogIn size={18} aria-hidden="true" />
                  {tr('Staff Login')}
                </Link>
                <a
                  href="#how-it-works"
                  className="st-btn-outline st-hero-btn"
                  onClick={e => { e.preventDefault(); scrollTo('how-it-works'); }}
                >
                  {tr('Learn How It Works')}
                </a>
              </div>
              <p className="st-hero-note">
                {tr('Clinical decision support tool: AI-assisted screening aids laboratory workflows and medical review; it does not replace physician diagnosis.')}
              </p>
            </div>

            <div className="st-hero-media">
              <div className="st-hero-frame">
                <img
                  src="/stitch/clinical-team-illustration.png"
                  alt={tr('Community health worker, laboratory technician, and doctor connected through the Manyam SickleCare AI healthcare network')}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Platform Overview */}
        <section id="about" className="st-section st-section-canvas">
          <div className="st-land-container">
            <div className="st-section-head">
              <h2>{tr('Platform Overview')}</h2>
              <p>{tr('Built for low-bandwidth rural clinics and Primary Health Centres to coordinate every stage of sickle cell screening and follow-up care.')}</p>
            </div>
            <div className="st-overview-grid">
              {overviewItems.map(({ icon: Icon, tone, title, body }) => (
                <article key={title} className="st-overview-card">
                  <span className={`st-icon-tile is-${tone}`}>
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3>{tr(title)}</h3>
                  <p>{tr(body)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="st-section st-section-surface">
          <div className="st-land-container">
            <div className="st-section-head">
              <h2>{tr('How It Works')}</h2>
              <p>{tr('A connected six-step clinical workflow from village outreach to confirmed medical follow-up.')}</p>
            </div>
            <ol className="st-steps-grid">
              {steps.map(({ num, icon: Icon, tone, title, body }) => (
                <li key={num} className="st-step-card">
                  <div className="st-step-top">
                    <span className="st-step-num st-mono">{num}</span>
                    <Icon size={19} className={`st-step-icon is-${tone}`} aria-hidden="true" />
                  </div>
                  <div className="st-step-body">
                    <h3>{tr(title)}</h3>
                    <p>{tr(body)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Community Awareness */}
        <section id="awareness" className="st-section st-section-canvas">
          <div className="st-land-container st-awareness-grid">
            <div className="st-awareness-media">
              <div className="st-awareness-frame">
                <AwarenessIllustration />
              </div>
            </div>
            <div className="st-awareness-copy">
              <div className="st-section-head">
                <h2>{tr('Community Awareness')}</h2>
                <p>{tr('Clear, accessible health information for families and community members across Alluri Sitarama Raju district.')}</p>
              </div>
              <div className="st-awareness-cards">
                {awarenessItems.map(({ title, body }) => (
                  <article key={title} className="st-awareness-card">
                    <h3>{tr(title)}</h3>
                    <p>{tr(body)}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer id="contact" className="st-land-footer">
        <div className="st-land-container">
          <div className="st-footer-grid">
            <div>
              <h3>Manyam SickleCare AI</h3>
              <p>{tr('A public health coordination platform supporting sickle-cell screening camps, laboratory triage, and medical follow-up in Alluri Sitarama Raju district, Andhra Pradesh.')}</p>
            </div>
            <div>
              <h3>{tr('Contact Information')}</h3>
              <p>{tr('District Medical & Health Office, Paderu, ASR District, AP')}</p>
              <p className="st-mono st-footer-email">support@manyamsicklecare.ap.gov.in</p>
              <p>{tr('Helpline: 104 · District Control Room (Placeholder)')}</p>
            </div>
            <div>
              <h3>{tr('Governance & Policies')}</h3>
              <ul className="st-footer-links">
                <li><Link to="/accessibility">{tr('Accessibility')}</Link></li>
                <li><Link to="/genetics">{tr('Genetic education')}</Link></li>
                <li><Link to="/emergency">{tr('Emergency guidance')}</Link></li>
                <li><Link to="/login">{tr('Staff portal')}</Link></li>
              </ul>
            </div>
          </div>
          <div className="st-footer-bottom">
            <p>
              <strong>{tr('Disclaimer')}:</strong>{' '}
              {tr('Manyam SickleCare AI is a clinical workflow and screening-support platform. AI-assisted microscopy analysis does not diagnose sickle cell disease on its own; all screening findings require confirmatory laboratory testing and clinical review by a qualified medical officer.')}
            </p>
            <p className="st-footer-copy">© 2026 Manyam SickleCare AI · Alluri Sitarama Raju District Health Coordination Initiative.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
