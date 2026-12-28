import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Dna,
  Droplets,
  ExternalLink,
  Eye,
  FileText,
  Hand,
  HeartPulse,
  HelpCircle,
  Home,
  Microscope,
  Play,
  Printer,
  ShieldAlert,
  Syringe,
  TrendingUp,
  Video,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { LanguageSelect, useI18n } from '../i18n';
import { useAuth } from '../auth';
import {
  CARE_PRACTICES,
  COMMUNITY_PROGRAMS,
  DISEASE_POINTS,
  EDUCATIONAL_CARDS,
  FAQ_ITEMS,
  MYTH_FACTS,
  SCENARIO_PRESETS,
  SCREENING_JOURNEY,
  SCREENING_POINTS,
  TRAIT_POINTS,
  WARNING_SIGNS,
} from './awareness-data';
import './awareness.css';

gsap.registerPlugin(ScrollTrigger);

function WarningIcon({ name }) {
  if (name === 'droplets') return <Droplets size={22} aria-hidden="true" />;
  if (name === 'zap') return <Zap size={22} aria-hidden="true" />;
  if (name === 'hand') return <Hand size={22} aria-hidden="true" />;
  if (name === 'shield') return <ShieldAlert size={22} aria-hidden="true" />;
  if (name === 'eye') return <Eye size={22} aria-hidden="true" />;
  return <TrendingUp size={22} aria-hidden="true" />;
}

function CareIcon({ name }) {
  if (name === 'clipboard') return <ClipboardCheck size={22} aria-hidden="true" />;
  if (name === 'water') return <Droplets size={22} aria-hidden="true" />;
  if (name === 'calendar') return <Calendar size={22} aria-hidden="true" />;
  if (name === 'syringe') return <Syringe size={22} aria-hidden="true" />;
  if (name === 'heart') return <HeartPulse size={22} aria-hidden="true" />;
  return <Dna size={22} aria-hidden="true" />;
}

export default function AwarenessCentre({ embedded = false }) {
  const { tr, lang, setLang } = useI18n();
  const { role } = useAuth();
  const rootRef = useRef(null);

  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [presetId, setPresetId] = useState('as-as');
  const [screeningExpanded, setScreeningExpanded] = useState(false);
  const [revealedMyths, setRevealedMyths] = useState({});
  const [openFaq, setOpenFaq] = useState(0);

  const selectedPreset = SCENARIO_PRESETS.find((item) => item.id === presetId) || SCENARIO_PRESETS[0];
  const allMythsRevealed = MYTH_FACTS.every((item) => revealedMyths[item.id]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.body.classList.contains('low-motion'));
    if (prefersReduced || !rootRef.current) return undefined;

    const ctx = gsap.context(() => {
      gsap.from('.aw-hero-animate', {
        y: 22,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });

      gsap.utils.toArray('.aw-reveal').forEach((el) => {
        gsap.from(el, {
          y: 22,
          opacity: 0,
          duration: 0.55,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 88%',
            once: true,
          },
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  function scrollToId(id) {
    const node = document.getElementById(id);
    if (!node) return;
    const reduced =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.body.classList.contains('low-motion');
    node.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' });
  }

  function toggleMyth(id) {
    setRevealedMyths((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleAllMyths() {
    const next = !allMythsRevealed;
    const updated = {};
    MYTH_FACTS.forEach((item) => {
      updated[item.id] = next;
    });
    setRevealedMyths(updated);
  }

  const audioEducUrl = lang === 'te' ? '/audio/education-te.mp3' : '/audio/education-en.mp3';
  const audioScreenUrl = lang === 'te' ? '/audio/screening-te.mp3' : '/audio/screening-en.mp3';

  return (
    <div className="aw-root" ref={rootRef}>
      {!embedded && (
        <>
          <a className="aw-skip" href="#aw-main">
            {tr('Skip to awareness content')}
          </a>
          <header className="aw-topbar">
            <div className="aw-topbar-inner">
              <Link className="aw-brand" to="/" aria-label="Manyam SickleCare AI">
                <img src="/brand/manyam-emblem.webp" alt="" width="40" height="40" />
                <span>
                  Manyam SickleCare AI
                  <small>{tr('Sickle Cell Awareness Centre')}</small>
                </span>
              </Link>

              <nav className="aw-nav" aria-label={tr('Main navigation')}>
                <button type="button" onClick={() => scrollToId('what-is-scd')}>
                  {tr('Condition')}
                </button>
                <button type="button" onClick={() => scrollToId('trait-vs-disease')}>
                  {tr('Trait vs Disease')}
                </button>
                <button type="button" onClick={() => scrollToId('warning-signs')}>
                  {tr('Warning Signs')}
                </button>
                <button type="button" onClick={() => scrollToId('early-screening')}>
                  {tr('Screening')}
                </button>
                <button type="button" onClick={() => scrollToId('myths-facts')}>
                  {tr('Care & Myths')}
                </button>
                <button type="button" onClick={() => scrollToId('resources')}>
                  {tr('Resources & FAQ')}
                </button>
              </nav>

              <div className="aw-top-actions">
                <LanguageSelect />
                <Link className="aw-btn-outline" to="/">
                  <Home size={15} aria-hidden="true" />
                  <span>{tr('Back to main site')}</span>
                </Link>
                <Link className="aw-btn-outline" to={role ? '/dashboard' : '/login'}>
                  {tr(role ? 'Dashboard' : 'Sign in')}
                </Link>
              </div>
            </div>
          </header>
        </>
      )}

      <main id="aw-main">
        {/* 1. HERO SECTION */}
        <section className="aw-hero">
          <div className="aw-container aw-hero-grid">
            <div>
              <span className="aw-label aw-hero-animate">
                <HeartPulse size={15} aria-hidden="true" />
                {tr('COMMUNITY HEALTH AWARENESS')}
              </span>
              <h1 className="aw-hero-animate">{tr('Know Sickle Cell. Protect Your Future.')}</h1>
              <p className="aw-lead aw-hero-animate">
                {tr(
                  'Understanding sickle cell disease is the first step towards healthier communities. Learn about the condition, recognise warning signs and understand the importance of early screening and proper care.'
                )}
              </p>
              <div className="aw-actions aw-hero-animate">
                <button type="button" className="aw-btn-primary" onClick={() => scrollToId('what-is-scd')}>
                  <BookOpen size={17} aria-hidden="true" />
                  <span>{tr('Explore Sickle Cell')}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
                <button type="button" className="aw-btn-secondary" onClick={() => setVideoModalOpen(true)}>
                  <Play size={16} aria-hidden="true" />
                  <span>{tr('Watch Awareness Video')}</span>
                </button>
              </div>
            </div>

            <figure className="aw-hero-visual aw-hero-animate" style={{ margin: 0 }}>
              <img
                src="/awareness/hero-sickle-awareness.webp"
                alt={tr(
                  'Medical illustration comparing normal red blood cells flowing smoothly with sickle-shaped red blood cells crowding a narrow blood vessel'
                )}
              />
              <figcaption className="aw-hero-caption">
                <span>{tr('Normal Red Blood Cells')} · {tr('Sickle-Shaped Red Blood Cells')}</span>
                <span>{tr('COMMUNITY HEALTH AWARENESS')}</span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* 2. UNDERSTANDING SICKLE CELL DISEASE */}
        <section className="aw-section aw-section--alt" id="what-is-scd">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label">{tr('Condition')}</span>
              <h2>{tr('What is Sickle Cell Disease?')}</h2>
              <p>
                {tr(
                  'Sickle cell disease is an inherited blood disorder that affects haemoglobin. Red blood cells can become rigid and crescent-shaped, potentially making it difficult for them to move through small blood vessels.'
                )}
              </p>
            </div>

            <div className="aw-grid-3 aw-reveal">
              {EDUCATIONAL_CARDS.map((card) => (
                <article
                  key={card.id}
                  className={`aw-card ${card.accent === 'crimson' ? 'aw-card--crimson' : 'aw-card--forest'}`}
                >
                  <span className="aw-card-badge">{card.badge}</span>
                  <h3>{tr(card.title)}</h3>
                  <p>{tr(card.body)}</p>
                </article>
              ))}
            </div>

            <figure className="aw-comparison-media aw-reveal" style={{ margin: '28px 0 0' }}>
              <img
                src="/awareness/normal-vs-sickle-cells.webp"
                alt={tr(
                  'Medical illustration comparing normal red blood cells flowing smoothly with sickle-shaped red blood cells crowding a narrow blood vessel'
                )}
              />
              <figcaption className="aw-caption-row">
                <div className="aw-caption-pill">
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>{tr('Smooth flow: round, flexible red blood cells')}</span>
                </div>
                <div className="aw-caption-pill aw-caption-pill--red">
                  <AlertTriangle size={17} aria-hidden="true" />
                  <span>{tr('Slowed flow: rigid sickle-shaped cells narrowing a small vessel')}</span>
                </div>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* 3. TRAIT VS DISEASE */}
        <section className="aw-section" id="trait-vs-disease">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label">{tr('Trait vs Disease')}</span>
              <h2>{tr('Understand the Difference')}</h2>
            </div>

            <div className="aw-grid-2 aw-reveal">
              <article className="aw-trait-card">
                <span className="aw-label">{tr('SICKLE CELL TRAIT')}</span>
                <h3>{tr('Sickle Cell Trait (HbAS)')}</h3>
                <ul className="aw-list">
                  {TRAIT_POINTS.map((point) => (
                    <li key={point}>
                      <CheckCircle2 size={18} color="#166534" aria-hidden="true" />
                      <span>{tr(point)}</span>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="aw-disease-card">
                <span className="aw-label aw-label--red">{tr('SICKLE CELL DISEASE')}</span>
                <h3>{tr('Sickle Cell Disease (HbSS)')}</h3>
                <ul className="aw-list">
                  {DISEASE_POINTS.map((point) => (
                    <li key={point}>
                      <AlertTriangle size={18} color="#991b1b" aria-hidden="true" />
                      <span>{tr(point)}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>

            <div className="aw-genetics-box aw-reveal">
              <div className="aw-genetics-header">
                <div>
                  <h3 style={{ margin: '0 0 4px', color: '#14532d' }}>{tr('Genetic Inheritance Pattern')}</h3>
                  <p style={{ margin: 0, fontSize: '0.92rem', color: '#3f5548' }}>
                    {tr('Chance per pregnancy (illustrative Mendelian model):')}
                  </p>
                </div>
                <Link className="aw-btn-secondary" to="/genetics">
                  <Dna size={16} aria-hidden="true" />
                  <span>{tr('Open Interactive Inheritance Explorer')}</span>
                </Link>
              </div>

              <div className="aw-preset-tabs" role="group" aria-label={tr('Select Parent Example')}>
                {SCENARIO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={preset.id === selectedPreset.id ? 'is-active' : ''}
                    onClick={() => setPresetId(preset.id)}
                    aria-pressed={preset.id === selectedPreset.id}
                  >
                    {tr(preset.label)}
                  </button>
                ))}
              </div>

              <div className="aw-inheritance-flow">
                <div className="aw-parents-pair">
                  <div className="aw-parent-pill">
                    <small style={{ display: 'block', fontSize: '0.72rem', opacity: 0.8 }}>{tr('Parent 1')}</small>
                    {selectedPreset.parent1}
                  </div>
                  <div className="aw-parent-pill">
                    <small style={{ display: 'block', fontSize: '0.72rem', opacity: 0.8 }}>{tr('Parent 2')}</small>
                    {selectedPreset.parent2}
                  </div>
                </div>

                <ArrowRight size={24} color="#14532d" aria-hidden="true" style={{ margin: '0 auto' }} />

                <div className="aw-outcomes-grid">
                  {selectedPreset.outcomes.map((outcome) => (
                    <div key={outcome.code} className={`aw-outcome-card tone-${outcome.tone}`}>
                      <strong>{outcome.pct}%</strong>
                      <span>{tr(outcome.label)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. SIGNS AND SYMPTOMS */}
        <section className="aw-section aw-section--alt" id="warning-signs">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label aw-label--red">{tr('Warning Signs')}</span>
              <h2>{tr('Recognise the Warning Signs')}</h2>
              <p>
                {tr(
                  'Symptoms differ from person to person and may start in early childhood. Clinical assessment is needed because these signs can also appear in other health conditions.'
                )}
              </p>
            </div>

            <div className="aw-grid-3 aw-reveal">
              {WARNING_SIGNS.map((item) => (
                <article key={item.title} className="aw-card">
                  <div className="aw-icon-box aw-icon-box--red">
                    <WarningIcon name={item.icon} />
                  </div>
                  <h3>{tr(item.title)}</h3>
                  <p>{tr(item.detail)}</p>
                </article>
              ))}
            </div>

            <div className="aw-emergency-panel aw-reveal" role="alert">
              <div className="aw-emergency-copy">
                <strong>{tr('EMERGENCY WARNING')}</strong>
                <p>
                  {tr(
                    'Seek urgent medical attention for fever, chest pain, breathing difficulty, sudden weakness, speech difficulty or severe unusual pain.'
                  )}
                </p>
              </div>
              <Link className="aw-btn-danger" to="/emergency">
                <HeartPulse size={17} aria-hidden="true" />
                <span>{tr('View Emergency Support Guide')}</span>
              </Link>
            </div>
          </div>
        </section>

        {/* 5. WHY EARLY SCREENING MATTERS */}
        <section className="aw-section" id="early-screening">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label">{tr('Screening')}</span>
              <h2>{tr('Early Screening. Better Health Support.')}</h2>
            </div>

            <div className="aw-grid-2 aw-reveal">
              <div className="aw-card aw-card--forest">
                <ul className="aw-list">
                  {SCREENING_POINTS.map((point) => (
                    <li key={point}>
                      <CheckCircle2 size={18} color="#166534" aria-hidden="true" />
                      <span>{tr(point)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="aw-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px' }}>
                <div>
                  <h3>{tr('How screening and confirmation work together')}</h3>
                  <p>
                    {tr(
                      'Initial screening helps spot individuals who may carry a sickle haemoglobin gene so they can receive confirmatory laboratory testing (HPLC / haemoglobin electrophoresis) and timely medical counselling.'
                    )}
                  </p>
                </div>
                <div className="aw-actions">
                  <button
                    type="button"
                    className="aw-btn-primary"
                    aria-expanded={screeningExpanded}
                    onClick={() => setScreeningExpanded((v) => !v)}
                  >
                    <Microscope size={17} aria-hidden="true" />
                    <span>{tr(screeningExpanded ? 'Hide Screening Details' : 'Learn About Screening')}</span>
                  </button>
                  <Link className="aw-btn-secondary" to="/health-kiosk">
                    <span>{tr('Manyam Health Kiosk')}</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>

            {screeningExpanded && (
              <div className="aw-audio-box" style={{ marginTop: '20px' }}>
                <strong style={{ color: '#14532d' }}>{tr('Uploaded Resource Preview')} · {tr('Screening')}</strong>
                <div className="aw-audio-grid">
                  <div className="aw-audio-item">
                    <strong>{tr('Play English Audio Guide')} — Screening</strong>
                    <audio controls preload="none" src="/audio/screening-en.mp3" />
                  </div>
                  <div className="aw-audio-item">
                    <strong>{tr('Play Telugu Audio Guide')} — స్క్రీనింగ్</strong>
                    <audio controls preload="none" src="/audio/screening-te.mp3" />
                  </div>
                </div>
              </div>
            )}

            <div className="aw-reveal" style={{ marginTop: '26px' }}>
              <h3 style={{ margin: '0 0 12px', color: '#14532d' }}>{tr('Screening Journey')}</h3>
              <div className="aw-journey-track">
                {SCREENING_JOURNEY.map((item) => (
                  <div key={item.step} className="aw-journey-step">
                    <span>{item.step}</span>
                    <h4>{tr(item.title)}</h4>
                    <p>{tr(item.sub)}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="aw-ai-notice aw-reveal" role="note">
              <Microscope size={22} aria-hidden="true" />
              <div>
                <strong>{tr('IMPORTANT NOTE ON AI SCREENING')}</strong>
                <p>
                  {tr(
                    'AI-assisted microscope blood smear image analysis in Manyam SickleCare AI is an experimental screening support aid only. It cannot independently diagnose or confirm sickle cell disease or trait. A confirmed clinical diagnosis always requires standard laboratory testing (such as HPLC or haemoglobin electrophoresis) and evaluation by a qualified doctor.'
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. LIVING WITH SICKLE CELL DISEASE */}
        <section className="aw-section aw-section--alt" id="living-with-scd">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label">{tr('Living with sickle cell disease')}</span>
              <h2>{tr('Care Makes a Difference')}</h2>
            </div>

            <div className="aw-grid-3 aw-reveal">
              {CARE_PRACTICES.map((item) => (
                <article key={item.title} className="aw-card">
                  <div className="aw-icon-box">
                    <CareIcon name={item.icon} />
                  </div>
                  <h3>{tr(item.title)}</h3>
                  <p>{tr(item.detail)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 7. MYTHS VS FACTS */}
        <section className="aw-section" id="myths-facts">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px', maxWidth: 'none' }}>
              <div>
                <span className="aw-label">{tr('Care & Myths')}</span>
                <h2>{tr("Let's Break the Myths")}</h2>
                <p>{tr('Tap any card to check the medical fact.')}</p>
              </div>
              <button type="button" className="aw-btn-secondary" onClick={toggleAllMyths}>
                {tr(allMythsRevealed ? 'Hide All Facts' : 'Reveal All Facts')}
              </button>
            </div>

            <div className="aw-grid-2 aw-reveal">
              {MYTH_FACTS.map((item) => {
                const open = Boolean(revealedMyths[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`aw-myth-card ${open ? 'is-revealed' : ''}`}
                    aria-expanded={open}
                    onClick={() => toggleMyth(item.id)}
                  >
                    <span className="aw-myth-tag aw-myth-tag--myth">{tr('MYTH')}</span>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#102418' }}>
                      {tr(item.myth)}
                    </div>
                    {open ? (
                      <>
                        <span className="aw-myth-tag aw-myth-tag--fact">{tr('FACT')}</span>
                        <div style={{ fontSize: '0.96rem', color: '#14532d', fontWeight: 600 }}>
                          {tr(item.fact)}
                        </div>
                      </>
                    ) : (
                      <div style={{ marginTop: '12px', fontSize: '0.84rem', fontWeight: 600, color: '#166534' }}>
                        {tr('Tap to see fact')} →
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 8. COMMUNITY AWARENESS */}
        <section className="aw-section aw-section--alt" id="community">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label">{tr('COMMUNITY HEALTH AWARENESS')}</span>
              <h2>{tr('Stronger Awareness. Healthier Communities.')}</h2>
              <p>
                {tr(
                  'Reaching rural and tribal communities across the Manyam hills through respectful, local-language health education and continuous care linkages.'
                )}
              </p>
            </div>

            <div className="aw-grid-4 aw-reveal">
              {COMMUNITY_PROGRAMS.map((item) => (
                <article key={item.id} className="aw-community-card">
                  <img src={item.image} alt={item.alt} loading="lazy" />
                  <div className="aw-community-card-body">
                    <h3>{tr(item.title)}</h3>
                    <p>{tr(item.detail)}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 9. EDUCATIONAL RESOURCE CENTRE */}
        <section className="aw-section" id="resources">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label">{tr('Resources & FAQ')}</span>
              <h2>{tr('Learn. Understand. Share.')}</h2>
              <p>
                {tr(
                  'Only genuine resources currently available on this site and verified national health sources are listed below.'
                )}
              </p>
            </div>

            <div className="aw-grid-3 aw-reveal">
              {/* Educational Videos */}
              <article className="aw-resource-card">
                <div>
                  <span className="aw-status-pill aw-status-pill--pending">
                    <Video size={14} aria-hidden="true" />
                    {tr('Not uploaded yet')}
                  </span>
                  <h3 style={{ marginTop: '10px' }}>{tr('Educational Videos')}</h3>
                  <p>
                    {tr(
                      'No awareness video file has been uploaded yet. You can listen to the verified English & Telugu audio education guides below right now.'
                    )}
                  </p>
                </div>
                <button type="button" className="aw-btn-secondary" onClick={() => setVideoModalOpen(true)}>
                  <Volume2 size={16} aria-hidden="true" />
                  <span>{tr('Play Telugu Audio Guide')}</span>
                </button>
              </article>

              {/* Telugu Awareness Posters */}
              <article className="aw-resource-card">
                <div>
                  <span className="aw-status-pill aw-status-pill--pending">
                    <FileText size={14} aria-hidden="true" />
                    {tr('Not uploaded yet')}
                  </span>
                  <h3 style={{ marginTop: '10px' }}>{tr('Telugu Awareness Posters')}</h3>
                  <p>
                    {tr(
                      'No standalone Telugu poster file has been uploaded yet. Switch this page to Telugu and use Print Summary for a community-ready handout view.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="aw-btn-secondary"
                  onClick={() => {
                    if (lang !== 'te') setLang('te');
                    setTimeout(() => window.print(), 150);
                  }}
                >
                  <Printer size={16} aria-hidden="true" />
                  <span>{tr('Open Printable Summary View')}</span>
                </button>
              </article>

              {/* Downloadable PDF Guides */}
              <article className="aw-resource-card">
                <div>
                  <span className="aw-status-pill aw-status-pill--ready">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    {tr('Available now')}
                  </span>
                  <h3 style={{ marginTop: '10px' }}>{tr('Downloadable PDF Guides')}</h3>
                  <p>
                    {tr(
                      'No patient information PDF booklet is uploaded yet. An illustrative sample laboratory report format PDF from this workspace and official mission resources are available.'
                    )}
                  </p>
                </div>
                <a className="aw-btn-secondary" href="/reports/demo-blood-report.pdf" target="_blank" rel="noreferrer">
                  <FileText size={16} aria-hidden="true" />
                  <span>{tr('View Sample Lab Report Format (PDF)')}</span>
                </a>
              </article>

              {/* Frequently Asked Questions */}
              <article className="aw-resource-card">
                <div>
                  <span className="aw-status-pill aw-status-pill--ready">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    {tr('Available now')}
                  </span>
                  <h3 style={{ marginTop: '10px' }}>{tr('Frequently Asked Questions')}</h3>
                  <p>
                    {tr(
                      'Read clear, medically reviewed answers covering causes, heredity, sickle cell trait vs disease, testing, care and where to seek medical support.'
                    )}
                  </p>
                </div>
                <button type="button" className="aw-btn-secondary" onClick={() => scrollToId('faq')}>
                  <HelpCircle size={16} aria-hidden="true" />
                  <span>{tr('Jump to FAQ Section')}</span>
                </button>
              </article>

              {/* Community Education Materials */}
              <article className="aw-resource-card">
                <div>
                  <span className="aw-status-pill aw-status-pill--ready">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    {tr('Available now')}
                  </span>
                  <h3 style={{ marginTop: '10px' }}>{tr('Community Education Materials')}</h3>
                  <p>
                    {tr(
                      'Listen to local-language audio guides in Telugu and English or open interactive learning tools tailored for rural health sessions.'
                    )}
                  </p>
                </div>
                <div className="aw-actions">
                  <Link className="aw-btn-secondary" to="/genetics">
                    <Dna size={15} aria-hidden="true" />
                    <span>{tr('Genetic Counselling')}</span>
                  </Link>
                  <a className="aw-btn-outline" href="https://sickle.nhm.gov.in/" target="_blank" rel="noreferrer">
                    <span>NHM</span>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </div>
              </article>
            </div>

            <div className="aw-audio-box aw-reveal">
              <strong style={{ color: '#14532d', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Volume2 size={18} aria-hidden="true" />
                {tr('Uploaded Resource Preview')} ({tr('English & తెలుగు')})
              </strong>
              <div className="aw-audio-grid">
                <div className="aw-audio-item">
                  <strong>{tr('Play English Audio Guide')}</strong>
                  <audio controls preload="none" src="/audio/education-en.mp3" />
                </div>
                <div className="aw-audio-item">
                  <strong>{tr('Play Telugu Audio Guide')}</strong>
                  <audio controls preload="none" src="/audio/education-te.mp3" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 10. FAQ SECTION */}
        <section className="aw-section aw-section--alt" id="faq">
          <div className="aw-container">
            <div className="aw-section-head aw-reveal">
              <span className="aw-label">{tr('Frequently Asked Questions')}</span>
              <h2>{tr('Frequently Asked Questions (FAQ)')}</h2>
            </div>

            <div className="aw-faq-list aw-reveal">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <article key={item.q} className="aw-faq-item">
                    <button
                      type="button"
                      className="aw-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    >
                      <span>{tr(item.q)}</span>
                      <ChevronDown
                        size={19}
                        aria-hidden="true"
                        style={{
                          transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.2s ease',
                          flexShrink: 0,
                        }}
                      />
                    </button>
                    {isOpen && <div className="aw-faq-panel">{tr(item.a)}</div>}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 11. FINAL CALL TO ACTION */}
        <section className="aw-cta">
          <div className="aw-container aw-reveal">
            <h2>{tr('Awareness Today. Better Care Tomorrow.')}</h2>
            <p>
              {tr(
                'Together, we can build healthier and more informed communities through awareness, screening and continuous healthcare support.'
              )}
            </p>
            <div className="aw-actions">
              <button
                type="button"
                className="aw-btn-primary"
                onClick={() => {
                  setScreeningExpanded(true);
                  scrollToId('early-screening');
                }}
              >
                <Activity size={17} aria-hidden="true" />
                <span>{tr('Explore Screening')}</span>
              </button>
              <Link className="aw-btn-secondary" to="/emergency">
                <HeartPulse size={17} aria-hidden="true" />
                <span>{tr('Find Healthcare Support')}</span>
              </Link>
              <button type="button" className="aw-btn-secondary" onClick={() => scrollToId('resources')}>
                <BookOpen size={17} aria-hidden="true" />
                <span>{tr('Explore Resources')}</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {videoModalOpen && (
        <div className="aw-modal-backdrop" onClick={() => setVideoModalOpen(false)}>
          <section
            className="aw-modal"
            role="dialog"
            aria-modal="true"
            aria-label={tr('Educational Audio Guide Modal')}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="aw-modal-header">
              <h3>{tr('Educational Audio Guide Modal')}</h3>
              <button
                type="button"
                className="aw-btn-outline"
                aria-label={tr('Close')}
                onClick={() => setVideoModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ color: '#3f5548', marginTop: 0 }}>
              {tr(
                'No awareness video file has been uploaded yet. Listen to our community audio explanations in Telugu or English while browsing the visual guides.'
              )}
            </p>
            <div className="aw-audio-item" style={{ marginBottom: '12px' }}>
              <strong>{tr(lang === 'te' ? 'Play Telugu Audio Guide' : 'Play English Audio Guide')}</strong>
              <audio controls autoPlay src={audioEducUrl} />
            </div>
            <div className="aw-audio-item" style={{ marginBottom: '16px' }}>
              <strong>{tr(lang === 'te' ? 'Play Telugu Audio Guide' : 'Play English Audio Guide')} ({tr('Screening')})</strong>
              <audio controls preload="none" src={audioScreenUrl} />
            </div>
            <div className="aw-actions">
              <button
                type="button"
                className="aw-btn-primary"
                onClick={() => {
                  setVideoModalOpen(false);
                  scrollToId('what-is-scd');
                }}
              >
                {tr('Explore Sickle Cell')}
              </button>
              <button type="button" className="aw-btn-secondary" onClick={() => setVideoModalOpen(false)}>
                {tr('Close')}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
