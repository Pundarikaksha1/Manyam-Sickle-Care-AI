import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, ClipboardList, HeartHandshake, Plus, Search, Users } from 'lucide-react';
import { useApp } from './appContext';
import { useAuth } from './auth';
import { fetchJsonWithTimeout } from './apiBase';
import { useI18n } from './i18n';
import './asha-dashboard.css';

const isPendingScreening = patient => patient.status === 'Registered' || patient.status === 'Pending screening';
const isPendingReferral = patient => patient.status === 'Referral pending' || patient.status === 'Pending referral';
const isFollowUpDue = patient => patient.status === 'Follow-up due';

function screeningStatus(patient) {
  if (isPendingScreening(patient)) return 'Pending screening';
  if (patient.status === 'Screening complete') return 'Screening complete';
  if (patient.status === 'Lab confirmation') return 'Awaiting lab confirmation';
  return 'Screening status not recorded';
}

function Status({ patient, tr }) {
  const status = screeningStatus(patient);
  return <span className={'asha-status ' + (status === 'Screening complete' ? 'complete' : status === 'Pending screening' ? 'pending' : 'neutral')}>{tr(status)}</span>;
}

function PatientRows({ patients, tr, onSelect }) {
  return <div className="asha-record-list">{patients.map(patient => <button type="button" className="asha-record" key={patient.id} onClick={() => onSelect(patient.id)} aria-label={`${tr('View sample record')} ${patient.name}`}>
    <span className="asha-record-person"><span className="asha-initial" aria-hidden="true">{patient.name?.charAt(0) || '?'}</span><span><strong>{patient.name}</strong><small>{patient.id} · {patient.village}</small></span></span>
    <Status patient={patient} tr={tr} /><ArrowRight size={18} aria-hidden="true" />
  </button>)}</div>;
}

function PatientDetail({ patient, onClose, tr }) {
  if (!patient) return null;
  return <section className="asha-detail" aria-label={tr('Sample patient record')}>
    <div className="asha-detail-heading"><div><span className="asha-kicker">{tr('SAMPLE PATIENT RECORD')}</span><h3>{patient.name}</h3></div><button type="button" onClick={onClose}>{tr('Close')}</button></div>
    <dl><div><dt>{tr('Patient ID')}</dt><dd>{patient.id}</dd></div><div><dt>{tr('Village')}</dt><dd>{patient.village}</dd></div><div><dt>{tr('Screening status')}</dt><dd>{tr(screeningStatus(patient))}</dd></div><div><dt>{tr('Care status')}</dt><dd>{tr(patient.status || 'Not recorded')}</dd></div></dl>
    <p>{tr('Sample data only. Clinical decisions and prescriptions require a qualified clinician.')}</p>
  </section>;
}

export default function AshaDashboard({ view = 'overview' }) {
  const { records } = useApp();
  const { session } = useAuth();
  const { tr } = useI18n();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [wfPatients, setWfPatients] = useState([]);
  const [collectors, setCollectors] = useState([]);
  const [assignPatientId, setAssignPatientId] = useState('');
  const [assignCollectorId, setAssignCollectorId] = useState('');
  const [assignPriority, setAssignPriority] = useState('ROUTINE');
  const [assignStatusMsg, setAssignStatusMsg] = useState('');
  const [assigning, setAssigning] = useState(false);
  const availablePatients = wfPatients.filter(p => !p.active_assignment);
  const assignedPatients = wfPatients.filter(p => p.active_assignment);
  // Fall back to the first free patient once the chosen one has been assigned.
  const patientToAssign = availablePatients.some(p => p.patient_id === assignPatientId) ? assignPatientId : availablePatients[0]?.patient_id || '';
  async function fetchWfPatients() {
    const { response, data } = await fetchJsonWithTimeout('/api/v1/workflow/patients', { headers: { Authorization: `Bearer ${session.token}` } }, 8000);
    if (!response.ok) throw new Error(data.detail || 'Could not load patients.');
    return data.patients || [];
  }
  useEffect(() => {
    if (!session?.token || (view !== 'overview' && view !== 'patients')) return;
    let alive = true;
    Promise.all([
      fetchWfPatients(),
      fetchJsonWithTimeout('/api/v1/workflow/references', { headers: { Authorization: `Bearer ${session.token}` } }, 8000),
    ]).then(([pts, rRes]) => {
      if (!alive) return;
      const cols = rRes.data?.collectors || [];
      setWfPatients(pts);
      setCollectors(cols);
      if (cols[0]?.user_id) setAssignCollectorId(cur => cur || cols[0].user_id);
    }).catch(() => {});
    return () => { alive = false; };
  }, [session?.token, view]);
  async function handleAssignCollector(event) {
    event.preventDefault();
    if (assigning || !session?.token || !patientToAssign || !assignCollectorId) return;
    setAssignStatusMsg('');
    setAssigning(true);
    try {
      const { response, data } = await fetchJsonWithTimeout('/api/v1/workflow/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
        body: JSON.stringify({ patient_id: patientToAssign, collector_user_id: assignCollectorId, priority: assignPriority }),
      }, 8000);
      if (!response.ok) throw new Error(data.detail || 'Could not assign collection task.');
      setAssignStatusMsg(`Assigned ${patientToAssign} (${data.assignment?.assignment_id}) to sample collector.`);
    } catch (err) {
      setAssignStatusMsg(err.message || 'Assignment failed.');
    }
    // Refresh after failures too: another worker may have assigned this patient.
    try { setWfPatients(await fetchWfPatients()); } catch { /* keep the current list */ }
    setAssigning(false);
  }
  const selectedId = searchParams.get('id');
  const selected = records.find(patient => patient.id === selectedId);
  const recent = [...records].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
  const list = view === 'referrals' ? records.filter(isPendingReferral) : view === 'followups' ? records.filter(isFollowUpDue) : records;
  const filtered = list.filter(patient => `${patient.name} ${patient.id} ${patient.village}`.toLowerCase().includes(query.toLowerCase()));
  const stats = [
    [Users, records.length, 'Registered patients'],
    [ClipboardList, records.filter(isPendingScreening).length, 'Pending screenings'],
    [HeartHandshake, records.filter(isPendingReferral).length, 'Pending referrals'],
    [CalendarDays, records.filter(isFollowUpDue).length, 'Follow-ups due'],
  ];
  const titles = { patients: 'Patient records', referrals: 'Referrals', followups: 'Follow-ups' };
  const descriptions = {
    patients: 'Find a sample patient record and check its care status.',
    referrals: 'Track sample referrals awaiting a clinician handoff.',
    followups: 'Review sample patients who need a follow-up visit.',
  };
  const select = id => setSearchParams({ id });
  const close = () => setSearchParams({});

  return <div className="asha-dashboard">
    <header className="asha-heading"><div><span className="asha-kicker">{tr('ASHA WORKSPACE')}</span><h1>{tr(view === 'overview' ? 'Dashboard overview' : titles[view])}</h1><p>{tr(view === 'overview' ? 'A clear view of your village care work.' : descriptions[view])}</p></div>{view === 'overview' && <Link className="asha-primary" to="/registration"><Plus size={19} aria-hidden="true" />{tr('Register New Patient')}</Link>}</header>
    <div className="asha-sample-note">{tr('Sample data only. Do not enter real patient information.')}</div>
    {view === 'overview' ? <>
      <section className="asha-stats" aria-label={tr('Dashboard statistics')}>{stats.map(([Icon, value, label]) => <article className="asha-stat" key={label}><span className="asha-stat-icon"><Icon size={21} aria-hidden="true" /></span><strong>{value}</strong><span>{tr(label)}</span></article>)}</section>
      <section className="asha-panel"><div className="asha-panel-heading"><div><h2>{tr('Recent patient records')}</h2><p>{tr('Screening and care status for the latest sample records.')}</p></div></div><PatientRows patients={recent} tr={tr} onSelect={id => navigate(`/patients?id=${encodeURIComponent(id)}`)} />{recent.length === 0 && <p className="asha-empty">{tr('No sample records yet.')}</p>}</section>
    </> : <section className="asha-panel"><div className="asha-panel-heading"><div><h2>{tr(titles[view])}</h2><p>{tr(descriptions[view])}</p></div><span className="asha-count">{list.length} {tr('sample records')}</span></div>{view === 'patients' && <label className="asha-search"><Search size={18} aria-hidden="true" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={tr('Search patients')} aria-label={tr('Search patients')} /></label>}<PatientRows patients={filtered} tr={tr} onSelect={select} />{filtered.length === 0 && <p className="asha-empty">{tr(view === 'referrals' ? 'No pending sample referrals.' : view === 'followups' ? 'No sample follow-ups due.' : 'No matching sample records.')}</p>}<PatientDetail patient={selected} onClose={close} tr={tr} /></section>}
    <p className="asha-clinical-note">{tr('ASHA workers coordinate care. Diagnosis and medication decisions belong to qualified clinicians.')}</p>
    {session?.token && (view === 'overview' || view === 'patients') && collectors.length > 0 && (
      <section className="asha-panel" style={{ marginTop: '18px' }} aria-label={tr('Sample Collector Task Assignment')}>
        <div className="asha-panel-heading"><div><h2>{tr('Assign Sample Collection Task')}</h2><p>{tr('Assign consented registered patients to an authorized Sample Collector in SQLite.')}</p></div><span className="asha-count">{wfPatients.length} {tr('synced patients')}</span></div>
        {wfPatients.length === 0 ? <p className="asha-empty">{tr('Register a patient with recorded consent to assign a sample collection task.')}</p> : availablePatients.length === 0 ? <p className="asha-empty">{tr('All synced patients already have an active collection task. Register a new patient to assign another.')}</p> : (
          <form onSubmit={handleAssignCollector} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '.78rem', fontWeight: 600 }}>{tr('Patient')}<select value={patientToAssign} onChange={e => setAssignPatientId(e.target.value)}>{availablePatients.map(p => <option key={p.patient_id} value={p.patient_id}>{p.patient_id} · {p.full_name} ({p.village})</option>)}</select></label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '.78rem', fontWeight: 600 }}>{tr('Collector')}<select value={assignCollectorId} onChange={e => setAssignCollectorId(e.target.value)}>{collectors.map(c => <option key={c.user_id} value={c.user_id}>{c.staff_id} · {c.full_name}</option>)}</select></label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '.78rem', fontWeight: 600 }}>{tr('Priority')}<select value={assignPriority} onChange={e => setAssignPriority(e.target.value)}><option value="ROUTINE">ROUTINE</option><option value="HIGH">HIGH</option><option value="URGENT">URGENT</option></select></label>
            <button type="submit" className="asha-primary" disabled={assigning}>{tr(assigning ? 'Assigning…' : 'Assign collector')}</button>
          </form>
        )}
        {assignStatusMsg && <p role="status" className="asha-clinical-note">{assignStatusMsg}</p>}
        {assignedPatients.length > 0 && <div className="asha-active-tasks">
          <h3>{tr('Active collection tasks')}</h3>
          <ul>{assignedPatients.map(p => <li key={p.patient_id}>
            <span><strong>{p.patient_id} · {p.full_name}</strong><small>{p.active_assignment.assignment_id} · {p.active_assignment.collector_name} · {p.active_assignment.priority}</small></span>
            <span className="asha-status pending">{tr(p.active_assignment.status.replaceAll('_', ' '))}</span>
          </li>)}</ul>
        </div>}
      </section>
    )}
  </div>;
}
