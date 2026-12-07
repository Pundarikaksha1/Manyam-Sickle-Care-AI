import { useI18n } from "./i18n";
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, Check, ChevronRight, Droplets, Eye, EyeOff, HeartPulse, Hospital, LockKeyhole, LogOut, Microscope, ShieldCheck, Stethoscope, Users } from 'lucide-react';
import './auth.css';
import './login-split.css';
import LoginScene from './LoginScene';
import Brand from './Brand';
import { LanguageSelect } from './i18n';
import WorkerLogin,{rememberedWorkerIdentity} from './WorkerLogin';
import DoctorLogin,{rememberedDoctorIdentity} from './DoctorLogin';
import AdminLogin,{rememberedAdminIdentity} from './AdminLogin';
import LabLogin,{rememberedLabIdentity} from './LabLogin';
import PhcLogin,{rememberedPhcIdentity} from './PhcLogin';
const common = ['/blood-report', '/dashboard', '/awareness', '/genetics', '/emergency', '/settings', '/accessibility', '/lifemap', '/health-card', '/pain-map', '/health-kiosk'];
export const roles = [{
  id: 'asha',
  name: 'ASHA worker',
  short: 'Community care',
  icon: Users,
  color: '#0e9f90',
  identity: 'asha@manyam.example',
  workerId: 'ASHA-001',
  label: 'Worker email',
  person: 'ASHA Worker',
  initials: 'AW',
  title: 'Bring care closer to every home.',
  description: 'Register patients, organise screenings and stay connected with families in your community.',
  paths: [...common, '/registration', '/screening', '/monitoring', '/map', '/camps', '/patients', '/referrals', '/follow-ups'],
  stats: [['24', 'Assigned villages'], ['18', 'Follow-ups due'], ['8', 'Visits this week']],
  actions: [['Register a patient', 'Create a consent-based sample record.', '/registration'], ['Start a screening', 'Record symptoms and referral guidance.', '/screening'], ['Plan your follow-ups', 'Review patient journeys and appointments.', '/monitoring']]
}, {
  id: 'doctor',
  name: 'Doctor',
  short: 'Clinical workspace',
  icon: Stethoscope,
  color: '#5586cc',
  identity: 'doctor@manyam.example',
  doctorId: 'DOC-001',
  label: 'Clinical email',
  person: 'Dr. Kavya',
  initials: 'DK',
  title: 'A clearer picture. More connected care.',
  description: 'Review laboratory records, explore simulated cell analysis and coordinate the next step in patient care.',
  paths: [...common, '/screening', '/analysis', '/reports', '/monitoring', '/map', '/doctor-patients', '/clinical-assessment', '/doctor-follow-ups'],
  stats: [['12', 'Records to review'], ['48', 'Lab confirmations pending'], ['8', 'Appointments today']],
  actions: [['Review laboratory reports', 'Open sample results and interpretations.', '/reports'], ['Open the analysis studio', 'Explore a clearly labelled analysis simulation.', '/analysis'], ['Review patient journeys', 'Coordinate follow-ups and referrals.', '/monitoring']]
}, {
  id: 'lab',
  name: 'Laboratory technician',
  short: 'Laboratory workspace',
  icon: Microscope,
  color: '#9580cb',
  identity: 'lab@manyam.example',
  labId: 'LAB-001',
  label: 'Laboratory email',
  person: 'Lab Technician',
  initials: 'LT',
  title: 'Every sample deserves a closer look.',
  description: 'Explore microscopy workflows and manage synthetic laboratory reports in a focused workspace.',
  paths: [...common, '/analysis', '/reports', '/samples', '/lab-results'],
  stats: [['48', 'Samples pending'], ['16', 'Sample reports reviewed'], ['128', 'Cells in sample simulation']],
  actions: [['Open analysis studio', 'Upload sample media and explore fixed mock outputs.', '/analysis'], ['Browse laboratory reports', 'View, print and download watermarked sample reports.', '/reports']]
}, {
  id: 'phc',
  name: 'PHC medical officer',
  short: 'PHC coordination',
  icon: Hospital,
  color: '#0284c7',
  identity: 'phc@manyam.example',
  phcId: 'PHC-001',
  label: 'Officer email',
  person: 'Dr. S. Rao',
  initials: 'SR',
  title: 'Coordinate village care with clarity.',
  description: 'Coordinate village screenings, ASHA follow-ups, referrals and outreach camps.',
  paths: [...common, '/phc-villages', '/phc-asha-workers', '/phc-referrals', '/phc-camps', '/reports', '/map'],
  stats: [['3', 'Assigned villages'], ['3', 'Assigned ASHA workers'], ['2', 'Pending referrals']],
  actions: [['Villages', 'Screening totals for the villages assigned to this sample PHC.', '/phc-villages'], ['ASHA Workers', 'Review village assignments and follow-up activity.', '/phc-asha-workers'], ['Referrals', 'Review sample referrals to nearby healthcare facilities.', '/phc-referrals'], ['Screening Camps', 'Review upcoming outreach and try scheduling a camp in an assigned sample village.', '/phc-camps']]
}, {
  id: 'admin',
  name: 'Administrator',
  short: 'Programme oversight',
  icon: ShieldCheck,
  color: '#bc904e',
  identity: 'admin@manyam.example',
  adminId: 'ADMIN-001',
  label: 'Administrator email',
  person: 'Administrator',
  initials: 'AD',
  title: 'Connect teams. Strengthen community care.',
  description: 'Review programme activity, coordinate outreach and oversee the sample workspace.',
  paths: ['/dashboard', '/staff-management', '/village-monitoring', '/camps', '/reports', '/map', '/settings', '/lifemap', '/accessibility', '/awareness', '/genetics', '/emergency', '/health-kiosk'],
  stats: [['2,840', 'Screenings completed'], ['24', 'Villages connected'], ['12', 'Healthcare teams']],
  actions: [['Community overview', 'Explore synthetic programme trends and activity.', '/dashboard'], ['Coordinate medical camps', 'Plan sample outreach with care teams.', '/camps'], ['Explore village coverage', 'Review aggregated synthetic coverage.', '/map']]
}];
export const DEMO_PASSWORD = 'CareAccess!2026';
export const SESSION_KEY = 'manyam-demo-session';
const AuthContext = createContext(null);
export function useAuth() {
  return useContext(AuthContext);
}
function readSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    return roles.some(r => r.id === saved?.roleId) && Number.isFinite(saved.expiresAt) && saved.expiresAt > Date.now() ? saved : null;
  } catch {
    return null;
  }
}
export function AuthProvider({
  children
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const [session, setSession] = useState(readSession);
  const role = roles.find(r => r.id === session?.roleId) || null;
  useEffect(() => {
    if (!session) {
      sessionStorage.removeItem(SESSION_KEY);
      return;
    }
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    const timer = setTimeout(() => setSession(null), Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [session]);
  const signIn = (id, identity, password) => {
    const chosen = roles.find(r => r.id === id);
    const entered=identity.trim().toLowerCase().replace(/@manyam\.demo$/,'@manyam.example');
    const matchesIdentity=chosen&&(entered===chosen.identity.toLowerCase()||(chosen.id==='asha'&&entered===chosen.workerId.toLowerCase())||(chosen.id==='doctor'&&entered===chosen.doctorId.toLowerCase())||(chosen.id==='admin'&&entered===chosen.adminId.toLowerCase())||(chosen.id==='lab'&&entered===chosen.labId.toLowerCase())||(chosen.id==='phc'&&entered===chosen.phcId.toLowerCase()));
    if (!matchesIdentity || ![DEMO_PASSWORD,'CareDemo!2026'].includes(password)) return false;
    setSession({
      roleId: id,
      expiresAt: Date.now() + 15 * 60 * 1000
    });
    return true;
  };
  const signOut = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
  };
  const setSessionMinutes = minutes => setSession(s => s ? {
    ...s,
    expiresAt: Date.now() + Number(minutes) * 60000
  } : null);
  return <AuthContext.Provider value={{
    session,
    role,
    signIn,
    signOut,
    setSessionMinutes
  }}>{translateUI(children)}</AuthContext.Provider>;
}
export function canAccess(role, path) {
  return Boolean(role?.paths.includes(path));
}
export const publicPaths = ['/awareness', '/genetics', '/emergency','/accessibility','/lifemap','/health-card','/pain-map','/health-kiosk'];
export function AccessGate({
  children
}) {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      role
    } = useAuth(),
    location = useLocation();
  const isPublic = publicPaths.includes(location.pathname) || location.pathname.startsWith('/health-kiosk/');
  if (isPublic && (role?.id !== 'admin' || canAccess(role, location.pathname))) return children;
  if (!role) return <Navigate to="/login" state={{
    from: location.pathname
  }} replace />;
  if (!canAccess(role, location.pathname)) return <section className="card access-denied"><LockKeyhole size={36} /><h1>{translateUI("This page isn’t available to your role.")}</h1><p>{translateUI("You’re signed in as ")}{translateUI(role.name)}{translateUI(". Choose a page from your workspace navigation.")}</p><Link className="btn" to="/dashboard">{translateUI("Return to my dashboard")}</Link></section>;
  return children;
}
export function LoginEntry(){const location=useLocation();return <Navigate to="/login/asha" state={location.state} replace/>;}
export function RoleLogin() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      roleId
    } = useParams(),
    location = useLocation(),
    navigate = useNavigate(),
    {
      signIn
    } = useAuth();
  const role = roles.find(r => r.id === roleId);
  const [identity, setIdentity] = useState(()=>roleId==='asha'?rememberedWorkerIdentity():roleId==='doctor'?rememberedDoctorIdentity():roleId==='admin'?rememberedAdminIdentity():roleId==='lab'?rememberedLabIdentity():roleId==='phc'?rememberedPhcIdentity():''),
    [password, setPassword] = useState(''),
    [visible, setVisible] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    setIdentity(roleId==='asha'?rememberedWorkerIdentity():roleId==='doctor'?rememberedDoctorIdentity():roleId==='admin'?rememberedAdminIdentity():roleId==='lab'?rememberedLabIdentity():roleId==='phc'?rememberedPhcIdentity():'');
    setPassword('');
    setError('');
    setVisible(false);
  }, [roleId]);
  if (!role) return <Navigate to="/login" replace />;
  const submit = e => {
    e.preventDefault();
    if (!signIn(role.id, identity, password)) {
      setError(role.id==='asha'?'Check your worker email or ASHA ID and password, then try again.':role.id==='doctor'?'Check your clinical email or Doctor ID and password, then try again.':role.id==='admin'?'Check your administrator email or Admin ID and password, then try again.':role.id==='lab'?'Check your laboratory email or Technician ID and password, then try again.':role.id==='phc'?'Check your officer email or PHC ID and password, then try again.':'These details do not match this role’s sample account. Use the account shown below.');
      return false;
    }
    const requested = location.state?.from;
    navigate(canAccess(role, requested) ? requested : '/dashboard', {
      replace: true
    });
    return true;
  };
  if(role.id==='asha')return <WorkerLogin role={{...role,passwordHint:DEMO_PASSWORD}} roles={roles} identity={identity} password={password} visible={visible} error={error} onIdentity={value=>{setIdentity(value);setError('')}} onPassword={value=>{setPassword(value);setError('')}} onVisible={()=>setVisible(!visible)} onSubmit={submit} onFill={()=>{setIdentity(role.identity);setPassword(DEMO_PASSWORD);setError('')}}/>;
  if(role.id==='doctor')return <DoctorLogin role={{...role,passwordHint:DEMO_PASSWORD}} roles={roles} identity={identity} password={password} visible={visible} error={error} onIdentity={value=>{setIdentity(value);setError('')}} onPassword={value=>{setPassword(value);setError('')}} onVisible={()=>setVisible(!visible)} onSubmit={submit} onFill={()=>{setIdentity(role.identity);setPassword(DEMO_PASSWORD);setError('')}}/>;
  if(role.id==='admin')return <AdminLogin role={{...role,passwordHint:DEMO_PASSWORD}} roles={roles} identity={identity} password={password} visible={visible} error={error} onIdentity={value=>{setIdentity(value);setError('')}} onPassword={value=>{setPassword(value);setError('')}} onVisible={()=>setVisible(!visible)} onSubmit={submit} onFill={()=>{setIdentity(role.identity);setPassword(DEMO_PASSWORD);setError('')}}/>;
  if(role.id==='lab')return <LabLogin role={{...role,passwordHint:DEMO_PASSWORD}} roles={roles} identity={identity} password={password} visible={visible} error={error} onIdentity={value=>{setIdentity(value);setError('')}} onPassword={value=>{setPassword(value);setError('')}} onVisible={()=>setVisible(!visible)} onSubmit={submit} onFill={()=>{setIdentity(role.identity);setPassword(DEMO_PASSWORD);setError('')}}/>;
  if(role.id==='phc')return <PhcLogin role={{...role,passwordHint:DEMO_PASSWORD}} roles={roles} identity={identity} password={password} visible={visible} error={error} onIdentity={value=>{setIdentity(value);setError('')}} onPassword={value=>{setPassword(value);setError('')}} onVisible={()=>setVisible(!visible)} onSubmit={submit} onFill={()=>{setIdentity(role.identity);setPassword(DEMO_PASSWORD);setError('')}}/>;
  return <div className="role-login" data-role={role.id} style={{
    '--role-accent': role.color
  }}><aside className="login-story"><Brand /><div className="login-story-content"><span className="login-role-badge"><role.icon size={17} />{translateUI(role.short)}</span><h1>{translateUI(role.title)}</h1><p>{translateUI(role.description)}</p><LoginScene role={role}/><ul>{translateUI(role.actions.map(([name]) => <li key={name}><Check size={17} />{translateUI(name)}</li>))}</ul></div><small>{translateUI("Early Screening. Timely Care. Healthier Tribal Communities.")}</small></aside><main className="login-form-side"><div className="login-language-row"><LanguageSelect /><Link className="back-to-roles" to="/">{translateUI("Back to home")}</Link></div><nav className="login-role-switcher" aria-label={translateUI('Choose a different role')}>{roles.map(option=><Link key={option.id} to={'/login/'+option.id} state={location.state} className={role.id===option.id?'active':''} aria-current={role.id===option.id?'page':undefined} aria-label={translateUI(option.name)+' '+translateUI('login')} title={translateUI(option.name)} style={{'--role-accent':option.color}}><option.icon size={18}/></Link>)}</nav><div className="login-form-content"><span className="role-choice-icon"><role.icon size={28} /></span><span className="eyebrow teal">{translateUI("MANYAM SICKLECARE AI")}</span><h2>{translateUI(role.name)}{translateUI(" login")}</h2><p>{translateUI("Welcome to your ")}{translateUI(role.short.toLowerCase())}{translateUI(".")}</p><form onSubmit={submit}><label className="field"><span>{translateUI(role.label)}</span><input name="identity" autoComplete="username" type="email" placeholder={translateUI(role.identity)} value={identity} required onChange={e => {
              setIdentity(e.target.value);
              setError('');
            }} /></label><label className="field"><span>{translateUI("Password")}</span><div className="password-field"><input name="password" autoComplete="current-password" type={visible ? 'text' : 'password'} value={password} required onChange={e => {
                setPassword(e.target.value);
                setError('');
              }} /><button type="button" onClick={() => setVisible(!visible)} aria-label={translateUI(visible ? 'Hide password' : 'Show password')}>{translateUI(visible ? <EyeOff size={19} /> : <Eye size={19} />)}</button></div></label>{translateUI(error && <p className="login-error" role="alert">{translateUI(error)}</p>)}<button className="btn login-submit" type="submit"><LockKeyhole size={17} />{translateUI("Sign in as ")}{translateUI(role.name.toLowerCase())}</button></form><div className="sample-account"><div><b>{translateUI("Workspace account")}</b><button onClick={() => {
              setIdentity(role.identity);
              setPassword(DEMO_PASSWORD);
              setError('');
            }}>{translateUI("Fill login details")}</button></div><p>{translateUI(role.label)}{translateUI(": ")}<code>{translateUI(role.identity)}</code></p><p>{translateUI("Password: ")}<code>{translateUI(DEMO_PASSWORD)}</code></p></div><p className="auth-disclaimer"><ShieldCheck size={16} />{translateUI(" Sample access is checked in this browser. Production authentication and server permissions require a backend.")}</p></div><footer><Link to="/awareness">{translateUI("Explore the awareness centre")}</Link><span>{translateUI("Synthetic data only")}</span></footer></main></div>;
}
export function RoleDashboard() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
    role
  } = useAuth();
  if (!role) return null;
  return <><div className="page-heading"><div><span className="eyebrow teal">{translateUI(role.short.toUpperCase())}</span><h1>{translateUI(`Welcome to your ${role.name.toLowerCase()} workspace.`)}</h1><p>{translateUI(role.person)}{translateUI(" · ")}{translateUI(role.description)}</p></div></div><section className="role-welcome" style={{
      '--role-accent': role.color
    }}><span className="role-choice-icon"><role.icon size={36} /></span><div><span className="eyebrow">{translateUI("CONNECTED BY CARE")}</span><h2>{translateUI(role.title)}</h2><p>{translateUI('Your navigation and available tools are tailored to your role.')}</p></div></section><div className="role-stats">{translateUI(role.stats.map(([n, l]) => <div className="card" key={l}><strong>{translateUI(n)}</strong><span>{translateUI(l)}</span><small>{translateUI("Synthetic sample data")}</small></div>))}</div><div className="role-actions">{translateUI(role.actions.map(([name, description, path]) => <Link key={path} className="card" to={path}><div><h3>{translateUI(name)}</h3><p>{translateUI(description)}</p></div><ChevronRight size={21} /></Link>))}</div></>;
}
export function SessionDetails() {
  const {
    tr: translateUI, locale: uiLocale
  } = useI18n();
  const {
      role,
      signOut,
      session,
      setSessionMinutes
    } = useAuth(),
    [minutes, setMinutes] = useState('15');
  return <><div className="session-profile"><span className="avatar">{translateUI(role?.initials)}</span><div><b>{translateUI(role?.person)}</b><span>{translateUI(role?.name)}</span></div><span className="pill">{translateUI("Active session")}</span></div><p className="muted">{translateUI("Your role determines the pages available in this sample. To use another role, sign out and choose its login.")}</p><label className="field"><span>{translateUI("Session duration")}</span><select value={minutes} onChange={e => {
        setMinutes(e.target.value);
        setSessionMinutes(e.target.value);
      }}><option value="15">{translateUI("15 minutes")}</option><option value="30">{translateUI("30 minutes")}</option><option value="60">{translateUI("60 minutes")}</option></select></label><p className="muted">{translateUI("Session expires at ")}{translateUI(session ? new Date(session.expiresAt).toLocaleTimeString(uiLocale, {
        hour: '2-digit',
        minute: '2-digit'
      }) : '—')}{translateUI(".")}</p><button className="btn secondary" onClick={signOut}><LogOut size={16} />{translateUI("Sign out")}</button><button className="btn secondary" onClick={signOut}>{translateUI("End session now")}</button></>;
}
