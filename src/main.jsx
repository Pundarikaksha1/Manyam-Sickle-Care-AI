import { useI18n } from "./i18n";
import React, { useState, useEffect, useRef, createContext, useContext } from 'react';
import { createRoot } from 'react-dom/client';
import { jsPDF } from 'jspdf';
import { HashRouter, Routes, Route, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowUpRight, Bell, Calendar, Check, ChevronRight, ChevronDown, ClipboardList, Dna, Download, Droplets, FileText, Globe, Heart, HeartPulse, LayoutDashboard, MapPin, Menu, Microscope, Moon, Plus, Search, Settings, ShieldCheck, Stethoscope, Sun, Users, Volume2, Wifi, WifiOff, X, ZoomIn, ZoomOut, Upload, Play, Pause, Phone, LogOut, Maximize, CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { patients as initialPatients, villages, sampleCamps, symptoms, download } from './data';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import '@fontsource/noto-sans-telugu/400.css';
import './style.css';
import './stitch-tokens.css';
import './locales/locale.css';
import './community/community.css';
import {Ctx,useApp} from './appContext';
import {CommunityProvider,useCommunity} from './community/store';
import AccessibilityPage,{AccessibilityProvider} from './community/Accessibility';
import {communityNav,LoadingModule} from './community/shared';
import {PainHistoryEmbed} from './community/PainMap';
const LifeMapDashboard=React.lazy(()=>import('./community/LifeMap'));
const PainMapPage=React.lazy(()=>import('./community/PainMap'));
const HealthKiosk=React.lazy(()=>import('./community/Kiosk'));
import PhcPreview, { PhcProvider, PhcWorkspace } from './PhcPreview';

import Brand from './Brand';
import AshaDashboard from './AshaDashboard';
import LabWorkspace, { LabProvider } from './LabWorkspace';
import DoctorWorkspace, { DoctorProvider } from './DoctorWorkspace';
import AnalysisHistoryReview from './AnalysisHistoryReview';
import ResearchAnalytics from './ResearchAnalytics';
import AdminWorkspace, { AdminProvider } from './AdminWorkspace';
import ReferenceLanding from './ReferenceLanding';
import { LocaleProvider, LanguageSelect } from './i18n';
import '@fontsource/noto-sans-telugu/500.css';
import '@fontsource/noto-sans-telugu/600.css';
import '@fontsource/noto-sans-telugu/700.css';
import { AuthProvider, useAuth, LoginEntry, RoleLogin, AccessGate, RoleDashboard, SessionDetails, canAccess, publicPaths } from './auth';
import { motion, MotionConfig } from 'framer-motion';
const Registration = React.lazy(() => import('./community/AadhaarRegistration'));
const BloodReportPage = React.lazy(() => import('./community/BloodReportReview'));
const CellLab = React.lazy(() => import('./CellLab'));
const RegionalMap = React.lazy(() => import('./RegionalMap'));
const PremiumLanding3D = React.lazy(() => import('./landing/PremiumLanding3D'));
const nav = [['Overview', '/dashboard', LayoutDashboard], ['Patient Registration', '/registration', Users], ['Sickle Cell Screening', '/screening', HeartPulse], ['AI Blood Cell Analysis', '/analysis', Microscope], ['Laboratory Reports', '/reports', FileText], ['Blood report review', '/blood-report', ClipboardList], ['Genetic Counselling', '/genetics', Dna], ['Village Health Map', '/map', MapPin], ['Patient Monitoring', '/monitoring', Activity], ['Medical Camps', '/camps', Calendar], ['Emergency Assistance', '/emergency', Heart], ['Settings', '/settings', Settings]];
const ashaNav = [['Dashboard overview', '/dashboard', LayoutDashboard], ['Patient registration', '/registration', Users], ['Patient records', '/patients', ClipboardList], ['Referrals', '/referrals', HeartPulse], ['Follow-ups', '/follow-ups', Activity]];
const labNav = [['Dashboard', '/dashboard', LayoutDashboard], ['Blood Samples', '/samples', Droplets], ['AI Analysis', '/analysis', Microscope], ['Lab Results', '/lab-results', ClipboardList], ['Reports', '/reports', FileText]];
const doctorNav = [['Dashboard', '/dashboard', LayoutDashboard], ['Patients', '/doctor-patients', Users], ['Reports', '/reports', FileText], ['Clinical Assessment', '/clinical-assessment', Stethoscope], ['Follow-ups', '/doctor-follow-ups', Calendar]];
const adminNav = [
  ['Dashboard', '/dashboard', LayoutDashboard], ['Staff Management', '/staff-management', Users],
  ['Village Monitoring', '/village-monitoring', MapPin],
  ['Reports', '/reports', FileText],
];
const phcNav = [
  ['Dashboard', '/dashboard', LayoutDashboard],
  ['Villages', '/phc-villages', MapPin],
  ['ASHA Workers', '/phc-asha-workers', Users],
  ['Referrals', '/phc-referrals', ClipboardList],
];
function Button({
  children,
  onClick,
  secondary = false,
  ...props
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  return <button className={'btn ' + (secondary ? 'secondary' : '')} onClick={onClick} {...props}>{translateUI(children)}</button>;
}
function Pill({
  children,
  tone = ''
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  return <span className={'pill ' + tone}>{translateUI(children)}</span>;
}
function App() {
  const community=useCommunity();
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
    lang,
    setLang
  } = useI18n();
  const {
    role
  } = useAuth();
  const [dark, setDark] = useState(() => { try { return localStorage.getItem('manyam-theme') === 'dark'; } catch { return false; } }),
    [toast, setToast] = useState(''),
    [records, setRecords] = useState(initialPatients),
    [offline, setOffline] = useState(!navigator.onLine),
    [mask, setMask] = useState(false),
    [large, setLarge] = useState(false),
    [low, setLow] = useState(false);
  useEffect(()=>{community.setOfflineDemo(offline)},[offline]);
  useEffect(()=>{if(!community.ready)return;setRecords(old=>{const added=community.list('registrations').filter(r=>!old.some(p=>p.id===r.patientId)).map(r=>({...r,id:r.patientId,status:'Registered',gender:'Prefer not to say'}));return added.length?[...old,...added]:old})},[community.ready,community.items]);
  const notify = m => setToast(m);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 4500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('manyam-theme', dark ? 'dark' : 'light'); } catch {}
    document.documentElement.lang = lang;
    document.documentElement.style.fontSize = large ? '18px' : '16px';
    document.body.classList.toggle('low-motion', low);
  }, [dark, lang, large, low]);
  useEffect(() => {
    const on = () => setOffline(false),
      off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return <Ctx.Provider value={{
    dark,
    setDark,
    lang,
    setLang,
    notify,
    records,
    setRecords,
    offline,
    setOffline,
    large,
    setLarge,
    low,
    setLow,
    mask,
    setMask
  }}><MotionConfig reducedMotion="user"><HashRouter><Scroll /><React.Suspense fallback={<LoadingModule/>}><Routes><Route path="/" element={<Landing />} /><Route path="/login" element={<LoginEntry />} /><Route path="/login/:roleId" element={<RoleLogin />} /><Route path="/phc-preview/*" element={<PhcPreview />} /><Route path="/health-kiosk/*" element={<HealthKiosk education={<Awareness/>} emergency={<Emergency/>}/>} /><Route path="/*" element={<AccessGate>{role?.id === 'lab' ? <LabProvider><Shell /></LabProvider> : role?.id === 'doctor' ? <DoctorProvider><Shell /></DoctorProvider> : role?.id === 'phc' ? <PhcProvider><Shell /></PhcProvider> : role?.id === 'admin' ? <AdminProvider><Shell /></AdminProvider> : <Shell />}</AccessGate>} /></Routes></React.Suspense></HashRouter></MotionConfig>{translateUI(toast && <div className="toast" role="status"><CheckCircle2 size={20} />{translateUI(toast)}<button onClick={() => setToast('')} aria-label={translateUI("Dismiss")}><X size={16} /></button></div>)}</Ctx.Provider>;
}
class LabBoundary extends React.Component {
  constructor(p) {
    super(p);
    this.state = {
      error: false
    };
  }
  static getDerivedStateFromError() {
    return {
      error: true
    };
  }
  render() {
    return this.state.error ? <div className="notice">3D is unavailable on this device. Choose the lightweight 2D view.</div> : this.props.children;
  }
}
function Scroll() {
  const {
    pathname
  } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
function Language() {
  return <LanguageSelect />;
}
function Cells({
  small = false
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  return <div className={'cells ' + (small ? 'small' : '')} aria-label={translateUI("Illustration of normal and sickle-shaped red blood cells")}><div className="orbital o1" /><div className="orbital o2" />{translateUI(Array.from({
      length: 8
    }, (_, i) => <span key={i} className={'blood-cell cell-' + i + (i === 2 || i === 6 ? ' sickle' : '')} />))}<div className="cell-caption"><span className="live-dot" />{translateUI(" HUMAN BIOLOGY, BETTER UNDERSTOOD")}</div></div>;
}
function Landing() {
  return <ReferenceLanding />;
}

const stitchRoleMeta = {
  asha: {
    brandSub: 'ASHA Field Portal',
    title: 'Namaste, ASHA Worker',
    mobileTitle: 'Namaste, ASHA Worker',
    fallbackSub: 'Village: Gondipalli · Paderu PHC',
    scope: '',
    scopeTone: '',
    showTheme: false,
    mobileTabs: [
      ['Dashboard', '/dashboard', LayoutDashboard],
      ['Register', '/registration', Users],
      ['Tracking', '/patients', ClipboardList],
      ['Follow-up', '/follow-ups', Calendar],
    ],
  },
  lab: {
    brandSub: 'Laboratory Portal',
    title: 'Laboratory Processing & AI Screening',
    mobileTitle: 'Laboratory Portal',
    fallbackSub: 'Paderu PHC Diagnostic Lab',
    scope: 'Model: MobileNetV3-Small',
    scopeTone: '',
    showTheme: false,
    mobileTabs: [
      ['Home', '/dashboard', LayoutDashboard],
      ['Verify', '/samples', Droplets],
      ['Upload & AI', '/analysis', Microscope],
      ['Reports', '/reports', FileText],
    ],
  },
  doctor: {
    brandSub: 'Doctor Clinical Portal',
    title: 'Clinical Review & Assessment',
    mobileTitle: 'Doctor Clinical Portal',
    fallbackSub: 'Medical Officer · Paderu Area Hospital',
    scope: '',
    scopeTone: '',
    showTheme: false,
    mobileTabs: [
      ['Home', '/dashboard', LayoutDashboard],
      ['Pending', '/reports', FileText],
      ['Review', '/clinical-assessment', Stethoscope],
    ],
  },
  phc: {
    brandSub: 'PHC Medical Officer',
    title: 'PHC Screening & Escalation Monitoring',
    mobileTitle: 'PHC Medical Officer',
    fallbackSub: 'Paderu PHC Cluster · Alluri Sitarama Raju District',
    scope: 'Monitoring & Escalation Scope',
    scopeTone: '',
    showTheme: false,
    mobileTabs: [
      ['Overview', '/dashboard', LayoutDashboard],
      ['Villages', '/phc-villages', MapPin],
      ['Workers', '/phc-asha-workers', Users],
      ['Referrals', '/phc-referrals', ClipboardList],
    ],
  },
  admin: {
    brandSub: 'Platform Administration',
    title: 'Centralized Platform Administration',
    mobileTitle: 'Platform Admin',
    fallbackSub: 'District System Governance · ASR District',
    scope: 'Clinical Edits Restricted',
    scopeTone: 'is-warning',
    showTheme: false,
    mobileTabs: [
      ['Overview', '/dashboard', LayoutDashboard],
      ['Users', '/staff-management', Users],
      ['Villages', '/village-monitoring', MapPin],
      ['Reports', '/reports', FileText],
    ],
  },
};

function Shell() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
    role,
    signOut,
    authError
  } = useAuth();
  const loc = useLocation(),
    navigate = useNavigate(),
    {
      dark,
      setDark,
      offline,
      records,
      lang
    } = useApp();
  const [menu, setMenu] = useState(false),
    [query, setQuery] = useState(''),
    [notifications, setNotifications] = useState(false),
    [unread, setUnread] = useState(true);
  const isAdmin = role?.id === 'admin';
  const roleMeta = role?.id ? stitchRoleMeta[role.id] : null;
  const isStitchRole = Boolean(roleMeta);
  const workspaceNav = { admin: adminNav, asha: ashaNav, lab: labNav, doctor: doctorNav, phc: phcNav }[role?.id] || nav;
  const current = [...workspaceNav,...communityNav].find(n => n[1] === loc.pathname) || workspaceNav[0];
  const todayLabel = new Intl.DateTimeFormat(uiLocale === 'te-IN' ? 'te-IN' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date());
  const topbarSub = role ? `${role.person}${role.staffId ? ` (${role.staffId})` : ''} · ${translateUI(roleMeta?.fallbackSub || role.short)}` : translateUI('Community Knowledge Centre');
  return <div className={'workspace ' + (role?.id === 'asha' ? 'asha-workspace' : role?.id === 'lab' ? 'lab-workspace' : role?.id === 'doctor' ? 'doctor-workspace' : role?.id === 'phc' ? 'phc-workspace' : isAdmin ? 'admin-workspace' : '')}>
    <aside className={menu ? 'sidebar open' : 'sidebar'}>
      <Brand subtitle={translateUI(roleMeta?.brandSub || 'ASR District Public Health')} />
      <div className="workspace-label">{translateUI(role ? role.short.toUpperCase() : 'COMMUNITY KNOWLEDGE CENTRE')}</div>
      <nav>{translateUI(workspaceNav.filter(([, path]) => role ? canAccess(role, path) : publicPaths.includes(path)).map(([name, path, Icon], i) => <React.Fragment key={path}>{translateUI(path === '/emergency' && <div className="nav-separator" />)}<Link onClick={() => setMenu(false)} className={loc.pathname === path ? 'active' : ''} to={path}><Icon size={18} /><span>{translateUI(lang === 'te' && i === 0 ? 'అవలోకనం' : name)}</span>{translateUI(path === '/analysis' && <b className="new-tag" aria-hidden="true">{translateUI("AI")}</b>)}</Link></React.Fragment>))}</nav>
      <div className="sidebar-bottom"><ShieldCheck size={20} /><div>{translateUI("Designed for care")}<small>{translateUI("Workspace · No real patient data")}</small></div></div>
      <Link className="logout" to={role ? '/login/asha' : '/login'} onClick={role ? event => { event.preventDefault(); navigate('/login/asha', { replace: true }); signOut(); } : undefined}><LogOut size={17} /> {translateUI(role ? 'Sign out' : 'Choose your login')}</Link>
    </aside>
    {translateUI(menu && <button className="scrim" onClick={() => setMenu(false)} aria-label={translateUI("Close navigation")} />)}
    <div className="workspace-main">
      <header className="topbar">
        <div className="st-topbar-left">
          <button className="icon-btn mobile-menu" onClick={() => setMenu(!menu)} aria-label={translateUI("Open navigation")}><Menu size={20} /></button>
          {isStitchRole ? (
            <div className="st-topbar-meta">
              <p className="st-topbar-title">
                <span className="st-title-desktop">{translateUI(roleMeta.title)}</span>
                <span className="st-title-mobile">{translateUI(roleMeta.mobileTitle || roleMeta.title)}</span>
              </p>
              <span className="st-topbar-sub">{topbarSub}</span>
            </div>
          ) : null}
          <div className={isStitchRole ? 'breadcrumb sr-only' : 'breadcrumb'}>{translateUI("Workspace ")}<ChevronRight size={14} /><b>{translateUI(current[0])}</b></div>
        </div>
        <div className="top-actions">
          {isStitchRole ? (
            <>
              {roleMeta.scope && <span className={`st-scope-pill${roleMeta.scopeTone ? ` ${roleMeta.scopeTone}` : ''}`}>{translateUI(roleMeta.scope)}</span>}
              <span className="st-topbar-date">{todayLabel}</span>
              <Language />
              <Link to="/settings" className="st-profile-link" aria-label={translateUI("Session profile")} title={translateUI(role.name)}>
                <span className="avatar">{translateUI(role.initials)}</span>
                <span className="st-profile-label">{translateUI("Profile")}</span>
              </Link>
            </>
          ) : (
            <>
              {translateUI(canAccess(role, '/monitoring') && <div className="global-search"><Search size={17} /><input placeholder={translateUI("Search patients, villages…")} aria-label={translateUI("Global search")} value={query} onChange={e => setQuery(e.target.value)} />{translateUI(query && <div className="search-results">{translateUI(records.filter(p => (p.name + p.id + p.village).toLowerCase().includes(query.toLowerCase())).map(p => <Link key={p.id} to="/monitoring" onClick={() => setQuery('')}>{translateUI(p.name)}<small>{translateUI(p.id)}{translateUI(" · ")}{translateUI(p.village)}</small></Link>))}{translateUI(!records.some(p => (p.name + p.id + p.village).toLowerCase().includes(query.toLowerCase())) && <p>{translateUI("No matching records")}</p>)}</div>)}</div>)}
              <span className={'connection ' + (offline ? 'offline' : '')}>{translateUI(offline ? <WifiOff size={15} /> : <Wifi size={15} />)}<span>{translateUI(offline ? 'Offline mode' : 'Online')}</span></span>
              <Language />
              <button className="icon-btn" aria-label={translateUI("Toggle theme")} onClick={() => setDark(!dark)}>{translateUI(dark ? <Sun size={18} /> : <Moon size={18} />)}</button>
              {translateUI(role && <div className="notification-wrap"><button className="icon-btn" aria-label={translateUI("Notifications")} onClick={() => setNotifications(!notifications)}><Bell size={19} />{translateUI(unread && <i />)}</button>{translateUI(notifications && <div className="notification-panel"><h3>{translateUI("Notifications")}</h3><p>{translateUI("3 sample follow-ups need attention.")}</p><p>{translateUI("Araku outreach camp · 02 December")}</p><Button secondary onClick={() => { setUnread(false); setNotifications(false); }}>{translateUI("Mark all as read")}</Button></div>)}</div>)}
              {translateUI(role ? <Link to="/settings" className="avatar" aria-label={translateUI("Session profile")} title={translateUI(role.name)}>{translateUI(role.initials)}</Link> : <Link className="public-session" to="/login">{translateUI("Sign in")}</Link>)}
            </>
          )}
        </div>
      </header>
      {roleMeta && (
        <nav className="stitch-mobile-tabs" aria-label={translateUI("Quick views")}>
          {roleMeta.mobileTabs.map(([label, path]) => (
            <Link key={path} to={path} className={loc.pathname === path ? 'active' : ''}>{translateUI(label)}</Link>
          ))}
        </nav>
      )}
      {authError && <p className="login-error" role="alert">{translateUI(authError)}</p>}
      {!isStitchRole && <div className="sample-banner"><ShieldCheck size={14} />{translateUI(" Workspace ")}<span>{translateUI("All patient records and clinical services are simulated.")}</span></div>}
      <motion.main key={loc.pathname} initial={{
        opacity: 0,
        y: 6
      }} animate={{
        opacity: 1,
        y: 0
      }} transition={{
        duration: .2
      }} className="page"><React.Suspense fallback={<LoadingModule/>}><Routes><Route path="dashboard" element={role?.id === 'doctor' ? <DoctorWorkspace /> : role?.id === 'lab' ? <LabWorkspace /> : role?.id === 'asha' ? <AshaDashboard /> : role?.id === 'phc' ? <PhcWorkspace /> : isAdmin ? <AdminWorkspace /> : <RoleDashboard />} /><Route path="phc-villages" element={<PhcWorkspace view="villages" />} /><Route path="phc-asha-workers" element={<PhcWorkspace view="workers" />} /><Route path="phc-referrals" element={<PhcWorkspace view="referrals" />} /><Route path="phc-camps" element={<PhcWorkspace view="camps" />} /><Route path="staff-management" element={<AdminWorkspace view="staff" />} /><Route path="village-monitoring" element={<AdminWorkspace view="villages" />} /><Route path="patients" element={<AshaDashboard view="patients" />} /><Route path="referrals" element={<AshaDashboard view="referrals" />} /><Route path="follow-ups" element={<AshaDashboard view="followups" />} /><Route path="doctor-patients" element={<DoctorWorkspace view="patients" />} /><Route path="clinical-assessment" element={<DoctorWorkspace view="assessment" />} /><Route path="doctor-follow-ups" element={<DoctorWorkspace view="followups" />} /><Route path="samples" element={<LabWorkspace view="samples" />} /><Route path="lab-results" element={<LabWorkspace view="results" />} /><Route path="registration" element={<Registration />} /><Route path="screening" element={<Screening />} /><Route path="analysis" element={role?.id === 'lab' ? <LabWorkspace view="analysis" /> : <Analysis />} /><Route path="history" element={<AnalysisHistoryReview />} /><Route path="analytics" element={<ResearchAnalytics />} /><Route path="reports" element={role?.id === 'doctor' ? <DoctorWorkspace view="reports" /> : role?.id === 'lab' ? <LabWorkspace view="reports" /> : isAdmin ? <AdminWorkspace view="reports" /> : <Reports />} /><Route path="blood-report" element={<BloodReportPage />} /><Route path="genetics" element={<Genetics />} /><Route path="map" element={isAdmin ? <Navigate to="/village-monitoring" replace /> : <VillageMap />} /><Route path="monitoring" element={<Monitoring />} /><Route path="camps" element={isAdmin ? <AdminWorkspace view="camps" /> : <Camps />} /><Route path="emergency" element={<Emergency />} /><Route path="settings" element={<Preferences />} /><Route path="accessibility" element={<AccessibilityPage/>}/><Route path="lifemap" element={<LifeMapDashboard/>}/><Route path="pain-map" element={<PainMapPage/>}/><Route path="*" element={<Navigate to="/dashboard" replace />} /></Routes></React.Suspense></motion.main>
      <div className="workspace-footer">{translateUI("Manyam SickleCare AI ")}<span>{translateUI("Thoughtfully built for healthier communities")}</span><ShieldCheck size={14} />{translateUI(" Synthetic data")}</div>
      {roleMeta && (
        <nav className="stitch-bottom-nav" aria-label={translateUI("Primary navigation")}>
          {roleMeta.mobileTabs.map(([label, path, Icon]) => (
            <Link key={path} to={path} className={loc.pathname === path ? 'active' : ''}>
              <Icon size={19} aria-hidden="true" />
              <span>{translateUI(label)}</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  </div>;
}
function Heading({
  eyebrow = 'COMMUNITY HEALTH',
  title,
  description,
  children
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  return <div className="page-heading"><div><span className="eyebrow teal">{translateUI(eyebrow)}</span><h1>{translateUI(title)}</h1><p>{translateUI(description)}</p></div><div className="heading-actions">{translateUI(children)}</div></div>;
}
function Card({
  title,
  sub,
  children,
  className = ''
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  return <section className={'card ' + className}>{translateUI((title || sub) && <div className="card-heading"><div><h3>{translateUI(title)}</h3>{translateUI(sub && <p>{translateUI(sub)}</p>)}</div></div>)}{translateUI(children)}</section>;
}
function Field({
  label,
  children,
  ...props
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  return <label className="field"><span>{translateUI(label)}</span>{React.isValidElement(children) ? React.cloneElement(children,{'aria-label':translateUI(label)}) : <input {...props} aria-label={translateUI(label)} />}</label>;
}
function Screening() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      notify
    } = useApp(),
    [selected, setSelected] = useState([]),
    [result, setResult] = useState(false);
  return <><div className="form-actions"><Link className="btn secondary" to="/pain-map">{translateUI("Record pain symptoms")}</Link></div><Heading title={translateUI("Listen first. Care follows.")} description={translateUI("A symptom questionnaire to support referral conversations.")} /><div className="notice amber-notice"><HeartPulse size={19} />{translateUI(" Severe breathlessness, chest pain, sudden weakness or a very unwell child need urgent medical attention. Use local emergency services.")}</div><Card title={translateUI("What has the patient experienced?")} sub={translateUI("Select all that apply. Symptoms alone cannot confirm sickle cell disease.")}><div className="symptom-grid">{translateUI(symptoms.map((s, i) => <button key={s} aria-pressed={selected.includes(s)} className={'symptom ' + (selected.includes(s) ? 'selected' : '')} onClick={() => {
          setSelected(p => p.includes(s) ? p.filter(x => x !== s) : [...p, s]);
          setResult(false);
        }}><span>{translateUI(i === 7 ? <Dna /> : <HeartPulse />)}</span>{translateUI(s)}<i>{translateUI(selected.includes(s) && <Check size={16} />)}</i></button>))}</div><div className="form-actions"><span>{translateUI(selected.length)}{translateUI(" selected")}</span><Button onClick={() => setResult(true)}>{translateUI("View referral guidance")}</Button></div></Card>{translateUI(result && <Card className="guidance" title={translateUI("The next step is a clinical conversation")}><p>{translateUI(selected.length ? 'Arrange an assessment with a qualified healthcare professional and discuss appropriate screening and confirmatory laboratory testing.' : 'No symptoms selected. Discuss routine screening eligibility and family history with a qualified healthcare professional.')}</p><p>{translateUI("There is no diagnostic score. Confirmatory testing and clinical interpretation are needed to determine disease or carrier status.")}</p><Button onClick={() => notify('Sample referral recorded. No clinical service has been contacted.')}>{translateUI("Create referral request")}</Button></Card>)}</>;
}
function Analysis() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      notify
    } = useApp(),
    [image, setImage] = useState(''),
    [name, setName] = useState('Sample sample'),
    [progress, setProgress] = useState(0),
    [running, setRunning] = useState(false),
    [done, setDone] = useState(false),
    [zoom, setZoom] = useState(1),
    [annotated, setAnnotated] = useState(true);
  const viewer = useRef(), uploadInput = useRef(), imageReader = useRef();
  useEffect(() => () => imageReader.current?.abort(), []);
  function replaceImage(nextImage, nextName) {
    setRunning(false);
    setProgress(0);
    setDone(false);
    setZoom(1);
    setImage(nextImage);
    setName(nextName);
  }
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setProgress(p => {
      if (p >= 100) {
        setRunning(false);
        setDone(true);
        return 100;
      }
      return p + 10;
    }), 180);
    return () => clearInterval(t);
  }, [running]);
  function upload(file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      notify('Choose a PNG, JPG or WebP image smaller than 10 MB.');
      return;
    }
    imageReader.current?.abort();
    const reader = new FileReader();
    imageReader.current = reader;
    reader.onload = () => {
      replaceImage(reader.result, file.name);
    };
    reader.onerror = () => notify('The image could not be opened. Please choose another image.');
    reader.readAsDataURL(file);
  }
  return <><Heading eyebrow="AI BLOOD CELL ANALYSIS STUDIO" title={translateUI("A closer look. A clearer conversation.")} description={translateUI("Explore an illustrative blood smear analysis workflow.")}><Link className="btn secondary" to="/blood-report">{translateUI("Blood report review")}</Link></Heading><div className="notice amber-notice"><Microscope size={18} />{translateUI(" Simulated Analysis — Not a Medical Diagnosis. Outputs are fixed sample values and do not analyse your image.")}</div><div className="studio"><Card title={translateUI("Image source")} sub={translateUI("Use sample or de-identified sample media")}><label className="upload-zone" onDragOver={e => e.preventDefault()} onDrop={e => {
          e.preventDefault();
          upload(e.dataTransfer.files[0]);
        }}><Upload size={28} /><b>{translateUI("Drop an image here")}</b><span>{translateUI("or click to browse")}</span><small>{translateUI("JPG, PNG, WebP · up to 10 MB")}</small><input ref={uploadInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label={translateUI("Upload blood-smear image")} onChange={e => { upload(e.target.files[0]); e.target.value = ""; }} /></label><h4>{translateUI("Sample gallery")}</h4><button className="sample-button" onClick={() => {
          imageReader.current?.abort();
          replaceImage('', 'Sample sample');
        }}><div className="sample-cells">{translateUI("◉ ◉ ◖ ◉")}</div>{translateUI("Illustrated blood smear")}</button><p className="muted">{translateUI("Microscope capture requires connected hardware. Upload a sample capture above.")}</p></Card><Card className="viewer-card"><div className="viewer-toolbar"><span>{translateUI(name)}</span><div><button aria-label={translateUI("Zoom in")} onClick={() => setZoom(Math.min(zoom + .2, 2.5))}><ZoomIn size={18} /></button><button aria-label={translateUI("Zoom out")} onClick={() => setZoom(Math.max(zoom - .2, .6))}><ZoomOut size={18} /></button><button aria-label={translateUI("Fullscreen")} onClick={() => {
              if (viewer.current.requestFullscreen) viewer.current.requestFullscreen();else notify('Fullscreen is unavailable in this browser');
            }}><Maximize size={18} /></button></div></div><div ref={viewer} className={'microscopy ' + (running ? 'scanning' : '')}><div style={{
            transform: `scale(${zoom})`
          }} className="smear-content">{translateUI(image ? <img src={image} alt={translateUI("Uploaded sample blood smear")} /> : Array.from({
              length: 38
            }, (_, i) => <span key={i} className={'smear-cell ' + (i % 7 === 0 ? 'elongated' : '')} style={{
              left: i * 29 % 90 + '%',
              top: i * 37 % 88 + '%',
              transform: `rotate(${i * 23}deg)`
            }} />))}{translateUI(done && annotated && <><div className="bounding b1"><small>{translateUI("Normal-appearing · SAMPLE")}</small></div><div className="bounding b2 abnormal"><small>{translateUI("Potentially sickle-shaped · SAMPLE")}</small></div></>)}</div>{translateUI(running && <div className="scan-line" />)}<span className="viewer-watermark">{translateUI("SYNTHETIC VISUALISATION")}</span></div><div className="viewer-bottom"><Pill>{translateUI(Math.round(zoom * 100))}{translateUI("%")}</Pill><label className="checkbox"><input type="checkbox" checked={annotated} onChange={e => setAnnotated(e.target.checked)} />{translateUI(" Show mock overlays")}</label></div><Button secondary onClick={() => uploadInput.current?.click()}><Upload size={18} />{translateUI("Upload another image")}</Button></Card><Card title={translateUI("Analysis summary")} sub={translateUI("Illustrative values only")}><Pill>{translateUI("Sample image quality: good")}</Pill><div className="analysis-progress"><span>{translateUI(running ? 'Simulating analysis…' : done ? 'Simulation complete' : 'Ready for simulation')}</span><progress max="100" value={progress} /></div>{translateUI([['Detected cells', done ? '128' : '—'], ['Normal-appearing', done ? '112' : '—'], ['Potentially abnormal', done ? '16' : '—']].map(([k, v]) => <div className="metric" key={k}><span>{translateUI(k)}</span><strong>{translateUI(v)}</strong></div>))}<Button disabled={running} onClick={() => {
          setProgress(0);
          setDone(false);
          setRunning(true);
        }}><Microscope size={17} />{translateUI(running ? 'Scanning…' : 'Run analysis preview')}</Button>{translateUI(done && <><p className="muted">{translateUI("Illustrative morphology labels require expert review. Blood smear imaging alone cannot establish disease or carrier status.")}</p><Button secondary onClick={() => notify('Sample review request recorded. No clinician has been notified.')}>{translateUI("Request clinical review")}</Button><Button secondary onClick={() => {
            download('simulated-analysis.txt', 'SIMULATED ANALYSIS — NOT A MEDICAL DIAGNOSIS\nFixed sample values: 128 cells; 112 normal-appearing; 16 potentially abnormal.\nNo image analysis performed.'.split('\n').map(translateUI).join('\n'));
            notify('Sample analysis downloaded');
          }}>{translateUI("Save screening record")}</Button></>)}</Card></div></>;
}
function Reports() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      records,
      notify,
      mask
    } = useApp(),
    [q, setQ] = useState(''),
    [category, setCategory] = useState('All'),
    [report, setReport] = useState(null);
  const categories = ['Point-of-care screening', 'HPLC', 'Haemoglobin electrophoresis', 'Complete blood count'];
  function content(p) {
    return [translateUI('SAMPLE — SYNTHETIC LABORATORY REPORT'),translateUI('Patient')+': '+(mask?translateUI('MASKED'):p.name)+' ('+p.id+')',translateUI('Sample')+': SAMPLE-8821',translateUI('Type')+': '+translateUI(report?.type||'HPLC'),translateUI('Collected')+': 2026-11-20',translateUI('Status')+': '+translateUI('Review preview'),translateUI('Haemoglobin variants')+': '+translateUI('Illustrative HbA 96%, HbA2 3%, HbF 1%'),translateUI('Clinical interpretation')+': '+translateUI('Example only; no diagnosis established.'),translateUI('Reviewing clinician')+': '+translateUI('Sample clinician'),translateUI('Verification')+': '+translateUI('SAMPLE ONLY')].join('\n');
  }
  ;
  function downloadPdf(p) {
    const pdf = new jsPDF();
    pdf.setFontSize(16);
    pdf.text(translateUI('SAMPLE — SYNTHETIC LABORATORY REPORT'), 14, 20);
    pdf.setFontSize(11);
    pdf.text(pdf.splitTextToSize(content(p), 180), 14, 34);
    pdf.save('sample-report-' + p.id + '.pdf');
  }
  return <><Heading title={translateUI("Reports that keep care connected.")} description={translateUI("Browse synthetic laboratory records and sample reports.")}><Link className="btn" to="/blood-report"><Upload size={18}/>{translateUI("Upload blood report")}</Link></Heading><div className="filter-bar"><Search size={18} /><input placeholder={translateUI("Search by patient or ID")} value={q} onChange={e => setQ(e.target.value)} /><select aria-label={translateUI("Report category")} value={category} onChange={e => setCategory(e.target.value)}>{translateUI(['All', ...categories].map(c => <option key={c} value={c}>{translateUI(c)}</option>))}</select></div><div className="report-grid">{translateUI(records.filter(p => (p.name + p.id).toLowerCase().includes(q.toLowerCase())).map((p, i) => ({
        ...p,
        type: categories[i % 4]
      })).filter(p => category === 'All' || p.type === category).map(p => <Card key={p.id}><div className="report-top"><FileText size={28} /><Pill>{translateUI("Review preview")}</Pill></div><h3>{translateUI(p.type)}</h3><p>{translateUI(p.name)}{translateUI(" · ")}{translateUI(p.id)}</p><p className="muted">{translateUI("Sample SAMPLE-882")}{translateUI(i(p.id))}{translateUI(" · 20 Nov 2026")}</p><Button secondary onClick={() => setReport(p)}>{translateUI("View report")}</Button></Card>))}</div>{translateUI(report && <Modal title={translateUI("Laboratory report")} onClose={() => setReport(null)}><div className="report-watermark">{translateUI("SAMPLE")}</div><pre className="report-text">{translateUI(content(report))}</pre><div className="form-actions"><Button onClick={() => download('sample-report-' + report.id + '.txt', content(report))}><Download size={16} />{translateUI("Download report")}</Button><Button secondary onClick={() => {
          window.print();
          notify('Print dialogue opened');
        }}>{translateUI("Print")}</Button><Button secondary onClick={() => downloadPdf(report)}><Download size={16} />{translateUI("Download PDF")}</Button></div></Modal>)}</>;
}
function i(s) {
  return s.slice(-1);
}
function Modal({
  title,
  onClose,
  children
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const ref = useRef();
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    const key = e => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const nodes = ref.current.querySelectorAll('button,input,select,textarea,a[href]');
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, []);
  return <div className="modal-backdrop" onClick={onClose}><section ref={ref} tabIndex="-1" role="dialog" aria-modal="true" aria-label={translateUI(title)} className="modal" onClick={e => e.stopPropagation()}><header><h2>{translateUI(title)}</h2><button className="icon-btn" aria-label={translateUI("Close")} onClick={onClose}><X /></button></header>{translateUI(children)}</section></div>;
}
function Genetics() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      notify,
      lang
    } = useApp(),
    [a, setA] = useState('AS'),
    [b, setB] = useState('AS');
  const results = [a[0] + b[0], a[0] + b[1], a[1] + b[0], a[1] + b[1]].map(x => x === 'SA' ? 'AS' : x);
  return <><Heading title={translateUI(lang === 'te' ? 'వారసత్వాన్ని అర్థం చేసుకోండి.' : 'Understanding inheritance, together.')} description={translateUI("An educational exploration of the simplified HbA / HbS inheritance model.")} /><div className="two-col"><Card title={translateUI("Explore possible combinations")} sub={translateUI("Each pregnancy is an independent event")}><div className="form-grid">{translateUI([[a, setA, 'Parent 1'], [b, setB, 'Parent 2']].map(([v, s, l]) => <Field key={l} label={translateUI(l)}><select value={v} onChange={e => s(e.target.value)}>{translateUI(['AA', 'AS', 'SS'].map(x => <option value={x} key={x}>{translateUI("Hb")}{translateUI(x)}</option>))}</select></Field>))}</div><div className="punnett"><span /><b>{translateUI(b[0])}</b><b>{translateUI(b[1])}</b>{translateUI([0, 1].map(row => <React.Fragment key={row}><b>{translateUI(a[row])}</b>{translateUI(results.slice(row * 2, row * 2 + 2).map((r, j) => <div className={'geno ' + r} key={j}>{translateUI("Hb")}{translateUI(r)}<small>{translateUI("25%")}</small></div>))}</React.Fragment>))}</div><div className="genetic-distribution">{translateUI(['AA', 'AS', 'SS'].map(x => <div key={x}><strong>{translateUI(results.filter(r => r === x).length * 25)}{translateUI("%")}</strong><span>{translateUI("Hb")}{translateUI(x)}</span></div>))}</div><p className="muted">{translateUI("This model covers only HbA and HbS. Other variants and clinical factors require professional interpretation.")}</p><Button onClick={() => notify('Sample counselling referral recorded. No service has been contacted.')}>{translateUI("Request counselling referral")}</Button></Card><div>{translateUI([['AA', 'HbAA', 'Two HbA copies in this simplified model.'], ['AS', 'HbAS · Sickle cell trait', 'One HbA and one HbS copy. Trait is different from sickle cell disease.'], ['SS', 'HbSS · Sickle cell disease', 'Two HbS copies. Clinical care and confirmatory testing are essential.']].map(([g, t, d]) => <Card key={g} title={translateUI(t)}><p>{translateUI(d)}</p></Card>))}<div className="notice"><Heart size={20} />{translateUI(" Everyone deserves respectful, informed support. Counselling helps people make their own choices.")}</div></div></div></>;
}
function VillageMap() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const [v, setV] = useState(villages[0]),
    [offline, setOffline] = useState(false);
  return <><Heading title={translateUI("A wider view of community care.")} description={translateUI("Village-level synthetic statistics. No individual patient locations.")}><Link className="btn" to="/lifemap">{translateUI("Open Manyam LifeMap")}</Link><Button secondary onClick={() => setOffline(!offline)}>{translateUI(offline ? <WifiOff size={17} /> : <MapPin size={17} />)} {translateUI(offline ? 'Offline preview active' : 'Use offline preview')}</Button></Heading><div className="map-layout"><Card className="map-card"><div className="map-top"><Pill>{translateUI(offline ? 'Offline schematic' : 'Illustrative regional map')}</Pill><select aria-label={translateUI("Select village")} value={v.name} onChange={e => setV(villages.find(x => x.name === e.target.value))}>{translateUI(villages.map(x => <option key={x.name} value={x.name}>{translateUI(x.name)}</option>))}</select></div>{translateUI(!offline ? <React.Suspense fallback={<div className="skeleton">{translateUI("Loading regional map…")}</div>}><RegionalMap villages={villages} selected={v} onSelect={setV} /></React.Suspense> : <div className="village-map"><svg viewBox="0 0 700 500" aria-hidden="true"><path d="M0 100Q140 170 210 80T500 110T700 80M0 380Q130 290 270 360T700 300" /><path className="map-river" d="M180 0Q370 140 310 240T460 500" /><path className="map-road" d="M0 250Q170 200 290 280T700 170" /></svg><span className="region-name">{translateUI("ALLURI SITHARAMA RAJU")}<br /><small>{translateUI("ILLUSTRATIVE GEOGRAPHY")}</small></span>{translateUI(villages.map(x => <button key={x.name} className={'map-pin ' + (v.name === x.name ? 'selected' : '')} style={{
            left: x.x + '%',
            top: x.y + '%'
          }} onClick={() => setV(x)}><MapPin size={26} /><span>{translateUI(x.name)}</span></button>))}<span className="map-phc"><Plus size={16} />{translateUI(" Sample PHC")}</span></div>)}</Card><Card title={translateUI(v.name)} sub={translateUI("Synthetic village overview")}><div className="coverage-value">{translateUI(v.coverage)}<small>{translateUI("%")}</small></div><p>{translateUI("Screening coverage")}</p><progress value={v.coverage} max="100" />{translateUI([['Residents in sample cohort', v.total], ['Screened', Math.round(v.total * v.coverage / 100)], ['Pending referrals', 12], ['Planned camps', 2]].map(([k, n]) => <div className="metric" key={k}><span>{translateUI(k)}</span><strong>{translateUI(n)}</strong></div>))}<p className="muted">{translateUI("Map markers and facilities are illustrative and must not be used for navigation or emergency assistance.")}</p></Card></div></>;
}
function Monitoring() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      records,
      notify
    } = useApp(),
    [q, setQ] = useState(''),
    [selected, setSelected] = useState(records[0]),
    [appointment, setAppointment] = useState(''),
    [notes, setNotes] = useState('');
  return <><div className="form-actions"><Link className="btn secondary" to="/pain-map">{translateUI("Interactive Pain Map")}</Link></div><Heading title={translateUI("Stay with every care journey.")} description={translateUI("Review synthetic timelines, appointments and referral progress.")} /><div className="two-col"><Card title={translateUI("Patient directory")}><div className="filter-bar"><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={translateUI("Search patients")} /></div>{translateUI(records.filter(p => (p.name + p.id).toLowerCase().includes(q.toLowerCase())).map(p => <button className={'directory-row ' + (selected.id === p.id ? 'selected' : '')} key={p.id} onClick={() => {
          setSelected(p);
          setNotes('');
          setAppointment('');
        }}><span className="mini-avatar">{translateUI(p.name[0])}</span><span>{translateUI(p.name)}<small>{translateUI(p.id)}{translateUI(" · ")}{translateUI(p.village)}</small></span><ChevronRight size={17} /></button>))}</Card><Card title={translateUI(selected.name)} sub={translateUI(selected.id + ' · Synthetic patient record')}><Pill tone="amber">{translateUI(selected.status)}</Pill><div className="timeline">{translateUI([['20 Nov', 'Screening recorded', 'Referral discussion documented.'], ['22 Nov', 'Laboratory record added', 'Sample result reviewed by sample clinician.'], ['24 Nov', 'Follow-up planned', 'Community worker to arrange next appointment.']].map(([d, t, p]) => <article key={d}><small>{translateUI(d)}</small><div><h4>{translateUI(t)}</h4><p>{translateUI(p)}</p></div></article>))}</div><Field label={translateUI("Schedule sample appointment")} type="datetime-local" value={appointment} onChange={e => setAppointment(e.target.value)} /><Field label={translateUI("Healthcare worker notes")}><textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder={translateUI("Synthetic notes only")} /></Field><div className="notice">{translateUI("Medication reminders should only reflect a clinician’s existing prescription. No medication or dose is generated.")}</div><Button onClick={() => notify(appointment || notes ? 'Care plan updated for ' + selected.id : 'Add an appointment or note first.')}>{translateUI("Save care plan")}</Button></Card></div><PainHistoryEmbed patientId={selected.id}/><Link className="text-link" to={'/lifemap?village='+selected.village}>{translateUI("Manyam LifeMap")}</Link></>;
}
function Camps() {
  const communityCamps=useCommunity().list('camps');
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      notify
    } = useApp(),
    [show, setShow] = useState(false),
    [camps, setCamps] = useState(sampleCamps);
  return <><Heading title={translateUI("Care, closer to home.")} description={translateUI("Plan outreach teams and track sample medical camps.")}><Link className="btn secondary" to="/lifemap">{translateUI("Manyam LifeMap")}</Link><Button onClick={() => setShow(true)}><Plus size={18} />{translateUI("Plan a camp")}</Button></Heading><div className="report-grid">{translateUI([...camps,...communityCamps].map((c, i) => <Card key={i}><div className="report-top"><Calendar size={28} /><Pill>{translateUI(i === 0 ? 'Registration open' : 'Planned')}</Pill></div><h2>{translateUI(c.village)}{translateUI(" outreach camp")}</h2><p>{translateUI(new Date(c.date + 'T12:00:00').toLocaleDateString(uiLocale, {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          }))}</p><p>{translateUI(c.team)}{translateUI(" · Illustrative location")}</p><div className="metric"><span>{translateUI("Registrations")}</span><strong>{translateUI(c.count)}</strong></div><progress max="40" value={c.count} /><p className="muted">{translateUI("Screenings: ")}{translateUI(Math.floor(c.count * .6))}{translateUI(" · Referrals: 3")}</p><Button secondary onClick={() => download('sample-camp-summary.txt', JSON.stringify({
          ...c,
          notice: 'SAMPLE CAMP — no real event'
        }, null, 2))}><Download size={16} />{translateUI("Download summary")}</Button></Card>))}</div>{translateUI(show && <Modal title={translateUI("Plan sample camp")} onClose={() => setShow(false)}><form onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setCamps([...camps, {
          village: f.get('village'),
          date: f.get('date'),
          team: f.get('team'),
          count: 0
        }]);
        setShow(false);
        notify('Sample camp added');
      }}><Field label={translateUI("Village")}><select name="village">{translateUI(villages.map(v => <option key={v.name} value={v.name}>{translateUI(v.name)}</option>))}</select></Field><Field label={translateUI("Date")} required type="date" name="date" min="2026-11-26" /><Field label={translateUI("Healthcare team")} name="team" required placeholder={translateUI("Team name")} /><Button>{translateUI("Create camp")}</Button></form></Modal>)}</>;
}
function Emergency() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      notify
    } = useApp(),
    [permission, setPermission] = useState(false);
  return <><Heading eyebrow="EMERGENCY ASSISTANCE" title={translateUI("When every moment matters.")} description={translateUI("This sample cannot contact emergency services or dispatch an ambulance.")} /><div className="emergency-card"><HeartPulse size={48} /><h2>{translateUI("Get help from local emergency services.")}</h2><p>{translateUI("For severe chest pain, difficulty breathing, stroke-like symptoms or a very unwell child, seek urgent medical attention.")}</p><Button onClick={() => notify('SIMULATION ONLY. No call placed and no ambulance dispatched.')}><Phone size={20} />{translateUI("Simulate emergency assistance")}</Button><strong>{translateUI("SAMPLE ACTION ONLY")}</strong></div><div className="two-col"><Card title={translateUI("Prepare to share your location")}><p>{translateUI("In a real emergency, give the dispatcher your village, nearby landmarks and a callback number.")}</p><label className="checkbox"><input type="checkbox" checked={permission} onChange={e => setPermission(e.target.checked)} />{translateUI(" I consent to the sample location-sharing flow.")}</label><Button secondary disabled={!permission} onClick={() => notify('Sample location permission confirmed. No location was collected or shared.')}>{translateUI("Preview location sharing")}</Button></Card><Card title={translateUI("Facility and contact directory")}><p>{translateUI("Verified local contacts have not been configured in this prototype.")}</p><p className="muted">{translateUI("Use your locally verified emergency number or the nearest known healthcare facility. Illustrative map facilities are not emergency destinations.")}</p></Card></div></>;
}
function Awareness() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      lang,
      notify,
      low
    } = useApp(),
    [cell, setCell] = useState('normal'),
    [playing, setPlaying] = useState(true),
    [rotation, setRotation] = useState(0),
    [zoom, setZoom] = useState(1),
    [fact, setFact] = useState(false),
    [use3d, setUse3d] = useState(false);
  function speak() {
    if (!('speechSynthesis' in window)) {
      notify('Audio is unavailable in this browser');
      return;
    }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(lang === 'te' ? 'సికిల్ సెల్ వ్యాధి వారసత్వంగా వచ్చే రక్త సంబంధిత వ్యాధి. వైద్య పరీక్షలు ముఖ్యమైనవి.' : 'Sickle cell disease is an inherited blood condition. Clinical screening and confirmatory testing can help people access appropriate care.');
    u.lang = lang === 'te' ? 'te-IN' : 'en-IN';
    const voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang === 'te' ? 'te' : 'en'));
    if (lang === 'te' && !voice) {
      notify('Telugu voice is not available on this device. The Telugu text is available to read.');
      return;
    }
    if (voice) u.voice = voice;
    u.onerror = () => notify('Audio is unavailable in this browser');
    speechSynthesis.speak(u);
  }
  return <><Heading title={translateUI("Knowledge is a form of care.")} description={translateUI("Explore sickle cell education at your own pace.")}><Button secondary onClick={speak}><Volume2 size={18} />{translateUI("Listen ")}{translateUI(lang === 'te' ? 'తెలుగు' : 'in English')}</Button></Heading><div className="two-col"><Card title={translateUI("A small cell. An important difference.")} sub={translateUI("Interactive educational cell illustration")}><Button secondary onClick={() => setUse3d(!use3d)}>{translateUI(use3d ? 'Use lightweight 2D view' : 'Explore interactive 3D')}</Button>{translateUI(use3d && !low ? <LabBoundary><React.Suspense fallback={<div className="skeleton">{translateUI("Loading 3D lab…")}</div>}><CellLab sickle={cell === 'sickle'} playing={playing} rotation={rotation} zoom={zoom} /></React.Suspense></LabBoundary> : <div className={'education-cell ' + (!playing || low ? 'paused' : '')} style={{
          '--rotation': rotation + 'deg',
          '--zoom': zoom
        }}><span className={'blood-cell ' + (cell === 'sickle' ? 'sickle' : '')} /><span className="oxygen">{translateUI("O₂")}</span></div>)}<div className="form-actions"><Button secondary onClick={() => setCell(cell === 'normal' ? 'sickle' : 'normal')}>{translateUI(cell === 'normal' ? 'Show sickle-shaped cell' : 'Show normal cell')}</Button><button className="icon-btn" onClick={() => setPlaying(!playing)} aria-label={translateUI(playing ? 'Pause animation' : 'Play animation')}>{translateUI(playing ? <Pause /> : <Play />)}</button></div><Field label={translateUI("Rotate illustration")}><input type="range" min="0" max="360" value={rotation} onChange={e => setRotation(e.target.value)} /></Field><Field label={translateUI("Zoom")}><input type="range" min="0.7" max="1.5" step="0.1" value={zoom} onChange={e => setZoom(e.target.value)} /></Field><p className="muted">{translateUI("Lightweight illustration · Shape comparison is educational and cannot determine an individual’s status.")}</p></Card><div><Card title={translateUI("What is sickle cell disease?")}><p>{translateUI("An inherited condition affecting haemoglobin, the protein that carries oxygen in red blood cells. Some cells can become rigid and sickle-shaped, affecting blood flow.")}</p><p>{translateUI("Symptoms may include pain, tiredness and infections. Symptoms vary, and professional assessment matters.")}</p></Card><Card title={translateUI("Trait and disease are different")}><p>{translateUI("People with sickle cell trait carry one HbS copy in the simplified HbA/HbS model. Trait is not the same as sickle cell disease.")}</p><Link className="text-link" to="/genetics">{translateUI("Explore inheritance ")}<ChevronRight size={16} /></Link></Card><Card title={translateUI("Myth or fact?")}><p>{translateUI("“Sickle cell disease spreads through everyday contact.”")}</p><Button secondary onClick={() => setFact(!fact)}>{translateUI(fact ? 'Hide explanation' : 'Reveal the answer')}</Button>{translateUI(fact && <p><b>{translateUI("Myth.")}</b>{translateUI(" It is inherited and does not spread through ordinary contact.")}</p>)}</Card></div></div><Card title={translateUI("National Sickle Cell Anaemia Elimination Mission")}><p>{translateUI("Learn about screening, awareness and care through the official national programme.")}</p><a className="text-link" href="https://sickle.nhm.gov.in/" target="_blank" rel="noreferrer">{translateUI("Visit the official mission website ")}<Globe size={16} /></a></Card><Card title={translateUI("Trusted learning resources")}><p><a className="text-link" href="https://www.cdc.gov/sickle-cell/sickle-cell-trait/" target="_blank" rel="noreferrer">{translateUI("CDC · Understanding sickle cell trait")}</a></p><a className="text-link" href="https://www.nhlbi.nih.gov/health/sickle-cell-disease/symptoms" target="_blank" rel="noreferrer">{translateUI("NHLBI · Symptoms and urgent care")}</a></Card><Card title={translateUI("Living with sickle cell disease")}><p>{translateUI("Keep clinical follow-ups, discuss symptoms promptly, and follow a qualified clinician’s individual care plan. Families and community health workers can help make appointments and care easier to access.")}</p></Card></>;
}
function Preferences() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
    dark,
    setDark,
    large,
    setLarge,
    low,
    setLow,
    offline,
    setOffline,
    notify,
    mask,
    setMask
  } = useApp();
  return <><Heading title={translateUI("Make this workspace yours.")} description={translateUI("Accessibility, session details and device preferences.")} /><div className="two-col"><Card title={translateUI("Accessibility & display")}>{translateUI([['Dark theme', dark, setDark], ['Larger text', large, setLarge], ['Low-bandwidth / reduced animation', low, setLow], ['Offline modenstration', offline, setOffline], ['Mask patient names in tables and report downloads', mask, setMask]].map(([l, v, s]) => <label className="setting-row" key={l}><span>{translateUI(l)}</span><input type="checkbox" role="switch" checked={v} onChange={e => s(e.target.checked)} /></label>))}<Language /></Card><Card title={translateUI("Privacy & session")}><SessionDetails /><Button secondary onClick={() => {
          clearDraft().then(() => notify('Locally saved sample draft removed')).catch(() => notify('Could not access device storage'));
        }}>{translateUI("Clear local draft")}</Button><p className="muted">{translateUI("Audit preview: Active session opened · Display preferences updated. Server authentication, encryption and audit services are not connected.")}</p></Card></div></>;
}
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
createRoot(document.getElementById('root')).render(<LocaleProvider><AuthProvider><CommunityProvider><AccessibilityProvider><App /></AccessibilityProvider></CommunityProvider></AuthProvider></LocaleProvider>);
