import React, { useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ChevronRight, Hospital, LockKeyhole, LogOut, Microscope, ShieldCheck, Stethoscope, TestTube2, Users, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Modal } from './community/shared';
import { useI18n } from './i18n';
import { ADMIN_ROLE, useAuth as useLocalAuth } from './supabaseAuth';
import './auth.css';
import './login-split.css';
import WorkerLogin from './WorkerLogin';
import DoctorLogin from './DoctorLogin';
import AdminLogin from './AdminLogin';
import LabLogin from './LabLogin';
import PhcLogin from './PhcLogin';
import CollectorLogin from './CollectorLogin';
import StaffLogin from './StaffLogin';

export { AuthProvider } from './supabaseAuth';

const common = ['/blood-report', '/dashboard', '/genetics', '/emergency', '/settings', '/accessibility', '/lifemap', '/pain-map', '/health-kiosk'];
// Order drives the login role switcher: it follows a sample through the care pathway.
export const roles = [{
  id: 'asha',
  name: 'ASHA worker',
  short: 'Community care',
  icon: Users,
  color: '#0e9f90',
  person: 'ASHA Worker',
  initials: 'AW',
  title: 'Bring care closer to every home.',
  description: 'Register patients, organise screenings and stay connected with families in your community.',
  paths: [...common, '/registration', '/screening', '/monitoring', '/map', '/camps', '/patients', '/referrals', '/follow-ups'],
  stats: [['24', 'Assigned villages'], ['18', 'Follow-ups due'], ['8', 'Visits this week']],
  actions: [['Register a patient', 'Create a consent-based sample record.', '/registration'], ['Start a screening', 'Record symptoms and referral guidance.', '/screening'], ['Plan your follow-ups', 'Review patient journeys and appointments.', '/monitoring']]
}, {
  id: 'collector',
  name: 'Sample collector',
  short: 'Sample collection custody',
  icon: TestTube2,
  color: '#14532d',
  person: 'Sample Collector',
  initials: 'SC',
  title: 'Every sample traced from home to lab.',
  description: 'Verify patient consent, record sterile collection, generate non-PII QR tags and transfer custody.',
  paths: ['/dashboard', '/assigned-patients', '/collect', '/sample-identification', '/collection-history', '/sample-transfer', '/notifications', '/profile', '/settings'],
  stats: [],
  actions: []
}, {
  id: 'lab',
  name: 'Laboratory technician',
  short: 'Laboratory workspace',
  icon: Microscope,
  color: '#9580cb',
  person: 'Lab Technician',
  initials: 'LT',
  title: 'Every sample deserves a closer look.',
  description: 'Explore microscopy workflows and manage synthetic laboratory reports in a focused workspace.',
  paths: [...common, '/analysis', '/reports', '/samples', '/lab-results', '/history', '/analytics'],
  stats: [['48', 'Samples pending'], ['16', 'Sample reports reviewed'], ['128', 'Cells in sample simulation']],
  actions: [['Open analysis studio', 'Upload sample media and explore fixed mock outputs.', '/analysis'], ['Browse laboratory reports', 'View, print and download watermarked sample reports.', '/reports']]
}, {
  id: 'doctor',
  name: 'Doctor',
  short: 'Clinical workspace',
  icon: Stethoscope,
  color: '#5586cc',
  person: 'Dr. Kavya',
  initials: 'DK',
  title: 'A clearer picture. More connected care.',
  description: 'Review laboratory records, explore simulated cell analysis and coordinate the next step in patient care.',
  paths: [...common, '/screening', '/analysis', '/reports', '/monitoring', '/map', '/doctor-patients', '/clinical-assessment', '/doctor-follow-ups', '/history', '/analytics'],
  stats: [['12', 'Records to review'], ['48', 'Lab confirmations pending'], ['8', 'Appointments today']],
  actions: [['Review laboratory reports', 'Open sample results and interpretations.', '/reports'], ['Open the analysis studio', 'Explore a clearly labelled analysis simulation.', '/analysis'], ['Review patient journeys', 'Coordinate follow-ups and referrals.', '/monitoring']]
}, {
  id: 'phc',
  name: 'PHC medical officer',
  short: 'PHC coordination',
  icon: Hospital,
  color: '#0284c7',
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
  person: 'Administrator',
  initials: 'AD',
  title: 'Connect teams. Strengthen community care.',
  description: 'Review programme activity, coordinate outreach and oversee the sample workspace.',
  paths: ['/dashboard', '/staff-management', '/village-monitoring', '/camps', '/reports', '/map', '/settings', '/lifemap', '/accessibility', '/genetics', '/emergency', '/health-kiosk', '/history', '/analytics'],
  stats: [['2,840', 'Screenings completed'], ['24', 'Villages connected'], ['12', 'Healthcare teams']],
  actions: [['Community overview', 'Explore synthetic programme trends and activity.', '/dashboard'], ['Coordinate medical camps', 'Plan sample outreach with care teams.', '/camps'], ['Explore village coverage', 'Review aggregated synthetic coverage.', '/map']]
}];
const loginPages = {
  asha: WorkerLogin,
  doctor: DoctorLogin,
  lab: LabLogin,
  phc: PhcLogin,
  admin: AdminLogin,
  collector: CollectorLogin
};

export function useAuth() {
  const auth = useLocalAuth();
  const role = useMemo(() => {
    if (!auth.session) return null;
    const descriptor = roles.find(({ id }) => id === auth.session.roleId);
    const name = auth.session.fullName?.trim();
    const initials = name?.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    return { ...descriptor, person: name || descriptor.person, initials: initials || descriptor.initials };
  }, [auth.session]);
  return { ...auth, role };
}

export function canAccess(role, path) {
  return Boolean(role?.paths.includes(path));
}

export const publicPaths = ['/awareness', '/education', '/genetics', '/emergency', '/accessibility', '/lifemap', '/pain-map', '/health-kiosk'];

export function AccessGate({ children }) {
  const { tr } = useI18n();
  const { role, loading } = useAuth();
  const { pathname, search, hash } = useLocation();
  const isPublic = publicPaths.includes(pathname) || pathname.startsWith('/health-kiosk/');
  if (isPublic && (role?.id !== ADMIN_ROLE || canAccess(role, pathname))) return children;
  if (!role && loading) return <section className="card" role="status">{tr('Verifying your session…')}</section>;
  if (!role) return <Navigate to="/login" state={{ from: { pathname, search, hash } }} replace />;
  if (!canAccess(role, pathname)) {
    return <section className="card access-denied">
      <LockKeyhole size={36} />
      <h1>{tr('This page isn’t available to your role.')}</h1>
      <p>{tr('You’re signed in as ')}{tr(role.name)}{tr('. Choose a page from your workspace navigation.')}</p>
      <Link className="btn" to="/dashboard">{tr('Return to my dashboard')}</Link>
    </section>;
  }
  return children;
}

export function LoginEntry() {
  const location = useLocation();
  const auth = useAuth();
  const requestedPath = location.state?.from?.pathname;
  const matchingRoles = requestedPath ? roles.filter(role => role.paths.includes(requestedPath)) : [];
  const exclusiveRole = matchingRoles.length === 1 ? matchingRoles[0].id : null;
  const targetRole = auth.mfa?.roleId || exclusiveRole || (requestedPath ? 'admin' : 'asha');
  return <Navigate to={'/login/' + targetRole} state={location.state} replace />;
}

export function RoleLogin() {
  const { roleId } = useParams();
  const location = useLocation();
  const auth = useAuth();
  const role = roles.find(({ id }) => id === roleId);
  if (!role) return <Navigate to="/login/asha" state={location.state} replace />;

  const requested = location.state?.from;
  const destination = canAccess(auth.role, requested?.pathname) ? requested : '/dashboard';
  return <><StaffLogin key={role.id} Portal={loginPages[role.id]} role={role} roles={roles} auth={auth} destination={destination} />{auth.mfa && <AuthMfaStep auth={auth} />}</>;
}

function AuthMfaStep({ auth }) {
  const { tr } = useI18n();
  const [code, setCode] = useState('');
  const setup = auth.mfa.mode === 'setup';
  return <Modal title={setup ? 'Set up your authenticator' : 'Verify your sign-in'} onClose={auth.cancelMfa}>
    {setup && <p>{tr('Set up an authenticator app to get your six-digit sign-in codes.')}</p>}
    {setup && !auth.mfa.revealed ? <button type="button" className="btn" onClick={auth.revealMfaSetup}>{tr('Set up authenticator')}</button> : <>
      {setup && <div className="authenticator-setup" title={tr('Authenticator setup QR code')}><QRCodeSVG value={auth.mfa.uri} title={tr('Authenticator setup QR code')} size={190}/><p>{tr('Scan this QR code in your authenticator app, or enter the setup key manually.')}</p><p><strong>{tr('Setup key')}</strong>: <code>{auth.mfa.secret}</code></p></div>}
      <form onSubmit={event => { event.preventDefault(); auth.verifyMfa(code); }}>
        <label className="field"><span>{tr('Six-digit authenticator code')}</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required /></label>
        {auth.authError && <p className="login-error" role="alert">{tr(auth.authError)}</p>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={auth.cancelMfa}><X size={17}/>{tr('Cancel sign-in')}</button><button type="submit" className="btn" disabled={auth.signingIn || code.length !== 6}>{tr(auth.signingIn ? 'Verifying code…' : 'Verify code')}</button></div>
      </form>
    </>}
  </Modal>;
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
  const { tr, locale } = useI18n();
  const { role, session, signOut } = useAuth();
  if (!session) return null;

  return <>
    <div className="session-profile">
      <span className="avatar">{role.initials}</span>
      <div><b>{role.person}</b><span>{tr(role.name)}</span></div>
      <span className="pill">{tr('Active session')}</span>
    </div>
    <p className="muted">{session.email} · {tr('Staff ID')} {session.staffId}</p>
    <p className="muted">{tr('Access token expires at ')}{new Date(session.expiresAt).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit'
    })}.</p>
    <button className="btn secondary" onClick={signOut}><LogOut size={16} />{tr('Sign out')}</button>
  </>;
}
