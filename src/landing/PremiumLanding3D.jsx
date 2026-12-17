import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import {
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Droplets,
  FileSpreadsheet,
  FileText,
  History,
  Home,
  Info,
  Mail,
  MapPin,
  Menu,
  Microscope,
  MonitorSmartphone,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { LanguageSelect, useI18n } from '../i18n';
import { FallbackRbcIllustration } from './RbcThreeScene';
import './premium-landing.css';

const RbcThreeScene = React.lazy(() => import('./RbcThreeScene'));

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

const QUICK_HIGHLIGHTS = [
  { Icon: Microscope, title: 'AI-Powered', sub: 'RBC Detection', tone: 'blue' },
  { Icon: Cpu, title: 'CNN-Based', sub: 'Classification', tone: 'teal' },
  { Icon: Camera, title: 'Camera Capture', sub: '& Analysis', tone: 'blue' },
  { Icon: ShieldCheck, title: 'Secure &', sub: 'Reliable', tone: 'green' },
  { Icon: FileSpreadsheet, title: 'PDF & CSV', sub: 'Reports', tone: 'blue' },
  { Icon: MonitorSmartphone, title: 'Works on', sub: 'Desktop & Mobile', tone: 'navy' },
];

const HOW_IT_WORKS_STEPS = [
  {
    num: 1,
    Icon: Microscope,
    title: 'Upload or Capture Blood Smear',
    tint: 'white',
    route: '/analysis',
  },
  {
    num: 2,
    Icon: Search,
    title: 'AI Analysis & Quality Check',
    tint: 'mint',
    route: '/analysis',
  },
  {
    num: 3,
    Icon: Droplets,
    title: 'Detect & Classify RBC Morphology',
    tint: 'white',
    route: '/analysis',
  },
  {
    num: 4,
    Icon: FileText,
    title: 'View Results & Download Report',
    tint: 'mint',
    route: '/reports',
  },
];

const KEY_FEATURES = [
  { Icon: Droplets, title: 'RBC Detection & Classification', route: '/analysis', accent: 'blue' },
  { Icon: Sparkles, title: 'Grad-CAM Explainability', route: '/analysis', accent: 'teal' },
  { Icon: CheckCircle2, title: 'Image Quality Assessment', route: '/analysis', accent: 'green' },
  { Icon: UserPlus, title: 'Patient Registration with Aadhaar Scan', route: '/registration', accent: 'blue' },
  { Icon: History, title: 'Analysis History', route: '/history', accent: 'navy' },
  { Icon: BarChart3, title: 'Comprehensive Reports', route: '/reports', accent: 'teal' },
];

function PortalBrandMark() {
  return (
    <Link className="ap-brand" to="/" aria-label="Manyam Sickle Care AI">
      <svg width="42" height="42" viewBox="0 0 48 48" aria-hidden="true">
        <path d="M24 5C18 14 13 21 13 27a11 11 0 0 0 22 0c0-6-5-13-11-22Z" fill="#dc2626" />
        <path d="M19 28a5 5 0 0 0 5 5" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M8 31c4 1 8 5 9 11-5-1-9-5-9-11Z" fill="#198754" />
        <path d="M40 31c-4 1-8 5-9 11 5-1 9-5 9-11Z" fill="#198754" />
      </svg>
      <span>
        <strong>Manyam Sickle Care AI</strong>
        <small>AI for Healthy Tribal Communities</small>
      </span>
    </Link>
  );
}

export default function PremiumLanding3D() {
  const { tr } = useI18n();
  const [menu, setMenu] = useState(false);
  const [fontScale, setFontScale] = useState(1);

  const rootRef = useRef(null);
  const heroProgressRef = useRef(0);
  const mouseRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e) => {
      mouseRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useLayoutEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.from('.ap-hero-stagger', {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power2.out',
      });

      gsap.to(heroProgressRef, {
        current: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: '.ap-hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 0.5,
        },
      });

      gsap.from('.ap-highlight-item', {
        y: 16,
        opacity: 0,
        duration: 0.45,
        stagger: 0.06,
        scrollTrigger: { trigger: '.ap-highlights-bar', start: 'top 90%' },
      });

      gsap.from('.ap-step-card', {
        y: 22,
        opacity: 0,
        duration: 0.5,
        stagger: 0.1,
        scrollTrigger: { trigger: '.ap-steps-row', start: 'top 85%' },
      });

      gsap.from('.ap-feature-tile', {
        y: 20,
        opacity: 0,
        duration: 0.45,
        stagger: 0.07,
        scrollTrigger: { trigger: '.ap-features-row', start: 'top 86%' },
      });
    }, rootRef);

    const onResize = () => ScrollTrigger.refresh();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      ctx.revert();
    };
  }, []);

  const scrollTo = (id) => {
    setMenu(false);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
      return;
    }
    gsap.to(window, {
      duration: 0.7,
      scrollTo: { y: `#${id}`, offsetY: 74 },
      ease: 'power2.inOut',
    });
  };

  return (
    <div ref={rootRef} className="ap-root" style={{ fontSize: `${fontScale * 100}%` }}>
      {/* Top Government Information Utility Bar */}
      <div className="ap-topbar">
        <div className="ap-container ap-topbar-inner">
          <div className="ap-topbar-left">
            <span className="ap-topbar-badge">
              <ShieldCheck size={14} />
              {tr('Government of Andhra Pradesh')}
            </span>
            <span className="ap-topbar-sep" aria-hidden="true">|</span>
            <span>{tr('Tribal Welfare Department')}</span>
            <span className="ap-topbar-sep ap-hide-sm" aria-hidden="true">|</span>
            <span className="ap-hide-sm">{tr('Health for All - A Healthy Tomorrow')}</span>
          </div>

          <div className="ap-topbar-right">
            <div className="ap-font-controls" role="group" aria-label={tr('Text size')}>
              <button type="button" onClick={() => setFontScale(s => Math.min(1.15, +(s + 0.05).toFixed(2)))} aria-label="Increase text size">A+</button>
              <button type="button" onClick={() => setFontScale(1)} aria-label="Reset text size">A</button>
              <button type="button" onClick={() => setFontScale(s => Math.max(0.9, +(s - 0.05).toFixed(2)))} aria-label="Decrease text size">A-</button>
            </div>
            <div className="ap-lang-wrap">
              <LanguageSelect />
            </div>
            <Link to="/login" className="ap-top-login">
              <UserRound size={14} />
              {tr('Login')}
            </Link>
          </div>
        </div>
      </div>

      {/* Main Navigation Header */}
      <header className="ap-header">
        <div className="ap-container ap-header-inner">
          <PortalBrandMark />

          <nav className={`ap-nav ${menu ? 'is-open' : ''}`} aria-label={tr('Main navigation')}>
            <button type="button" className="is-pill-active" onClick={() => scrollTo('home')}>
              <Home size={15} />
              {tr('Home')}
            </button>
            <button type="button" onClick={() => scrollTo('how-it-works')}>{tr('About')}</button>
            <button type="button" onClick={() => scrollTo('key-features')}>{tr('Features')}</button>
            <button type="button" onClick={() => scrollTo('how-it-works')}>{tr('How It Works')}</button>
            <Link to="/dashboard">{tr('Dashboard')}</Link>
            <Link to="/awareness">{tr('Resources')}</Link>
            <button type="button" onClick={() => scrollTo('footer-contact')}>{tr('Contact')}</button>
          </nav>

          <div className="ap-header-right">
            <div className="ap-initiative-badge" title="Digital Health Screening Initiative">
              <span className="ap-initiative-dot" />
              <span>Digital Health<small>Public Screening Portal</small></span>
            </div>
            <button
              type="button"
              className="ap-menu-btn"
              onClick={() => setMenu(m => !m)}
              aria-expanded={menu}
              aria-label={tr(menu ? 'Close main menu' : 'Open main menu')}
            >
              {menu ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Banner */}
      <section className="ap-hero" id="home">
        <div className="ap-hero-3d-bg" aria-hidden="true">
          <Suspense fallback={<FallbackRbcIllustration />}>
            <RbcThreeScene scrollProgressRef={heroProgressRef} mouseRef={mouseRef} cellMode="hero" bgHex="#0b3b75" />
          </Suspense>
        </div>
        <div className="ap-hero-scrim" aria-hidden="true" />

        <div className="ap-container ap-hero-content-wrap">
          <div className="ap-hero-copy">
            <h1 className="ap-hero-stagger">
              <span className="ap-hero-brand-line">Manyam Sickle Care AI</span>
              <span className="ap-hero-sub-line">{tr('Smarter Blood Analysis.')}</span>
              <span className="ap-hero-sub-line">
                <strong className="ap-green-word">{tr('Healthier')}</strong> {tr('Tribal Communities.')}
              </span>
            </h1>
            <p className="ap-hero-stagger">
              {tr('AI-powered solution for early identification of sickle-shaped red blood cells and better healthcare support in Alluri Sitarama Raju district.')}
            </p>
            <div className="ap-hero-actions ap-hero-stagger">
              <Link to="/analysis" className="ap-btn-primary">
                <BarChart3 size={17} />
                {tr('Start Analysis')}
                <ArrowRight size={16} />
              </Link>
              <button type="button" className="ap-btn-outline" onClick={() => scrollTo('how-it-works')}>
                <Info size={17} />
                {tr('Learn More')}
              </button>
            </div>
          </div>

          <div className="ap-hero-tagline" aria-hidden="true">
            <span>Healthy Blood...</span>
            <span>Healthy Society...</span>
          </div>
        </div>
      </section>

      {/* 6-Item Quick Highlights Strip */}
      <section className="ap-highlights-bar" aria-label={tr('Platform Highlights')}>
        <div className="ap-container ap-highlights-grid">
          {QUICK_HIGHLIGHTS.map(({ Icon, title, sub, tone }) => (
            <div key={title + sub} className="ap-highlight-item">
              <span className={`ap-hi-icon ap-hi-${tone}`}><Icon size={20} /></span>
              <div>
                <strong>{tr(title)}</strong>
                <span>{tr(sub)}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works — 4-Step Process */}
      <section className="ap-section ap-how-section" id="how-it-works">
        <div className="ap-container">
          <div className="ap-section-title">
            <h2>{tr('How It Works')}</h2>
            <p>{tr('A Simple 4-Step Process for Accurate Blood Analysis')}</p>
          </div>

          <div className="ap-steps-row">
            {HOW_IT_WORKS_STEPS.map((s, idx) => (
              <React.Fragment key={s.num}>
                <Link to={s.route} className={`ap-step-card ap-step-${s.tint}`}>
                  <span className="ap-step-num">{s.num}</span>
                  <span className="ap-step-icon"><s.Icon size={26} /></span>
                  <h3>{tr(s.title)}</h3>
                </Link>
                {idx < HOW_IT_WORKS_STEPS.length - 1 && (
                  <span className="ap-step-arrow" aria-hidden="true">
                    <ChevronRight size={22} />
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </section>

      {/* Our Key Features — 6 Cards */}
      <section className="ap-section ap-features-section" id="key-features">
        <div className="ap-container">
          <div className="ap-section-title">
            <h2>{tr('Our Key Features')}</h2>
            <p>{tr('Advanced AI Tools for Better Healthcare')}</p>
          </div>

          <div className="ap-features-row">
            {KEY_FEATURES.map(({ Icon, title, route, accent }) => (
              <Link key={title} to={route} className="ap-feature-tile">
                <span className={`ap-ft-icon ap-hi-${accent}`}><Icon size={24} /></span>
                <h3>{tr(title)}</h3>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Government-Style Footer */}
      <footer className="ap-footer" id="footer-contact">
        <div className="ap-container ap-footer-inner">
          <div className="ap-footer-left">
            <span className="ap-footer-slogan">{tr('Technology for Better Blood Health')}</span>
            <svg width="72" height="22" viewBox="0 0 72 22" fill="none" aria-hidden="true">
              <path d="M2 12h18l5-8 6 15 6-11 4 4h29" stroke="#22d3ee" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          <div className="ap-footer-center">
            <span><MapPin size={15} /> {tr('Alluri Sitarama Raju District, Andhra Pradesh')}</span>
            <span className="ap-topbar-sep" aria-hidden="true">|</span>
            <span><Phone size={15} /> {tr('Helpline: 1962')}</span>
            <span className="ap-topbar-sep" aria-hidden="true">|</span>
            <span><Mail size={15} /> health-ap@nic.in</span>
          </div>

          <div className="ap-footer-right">
            <span>{tr('Screening Support Portal · Not for Standalone Diagnosis')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
