import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from './auth';
import { useCommunity } from './community/store';
import { useI18n } from './i18n';
import { loadWorkflowPatients, workflowRequest } from './workflowSync';

const REFRESH_MS = 15000;
const FLOW = ['Register patient', 'Assign collector', 'Collector takes sample', 'Lab receives sample'];
// Status -> [label, number of FLOW steps finished]
const PROGRESS = {
  ASSIGNED: ['Waiting for collector', 2],
  IDENTITY_VERIFIED: ['Collection started', 2],
  COLLECTED: ['Sample collected', 3],
  TRANSFERRED: ['Sent to lab', 3],
  RECEIVED_BY_LAB: ['Received by lab', 4],
  ACCEPTED_BY_LAB: ['Accepted by lab', 4],
};

export default function CollectorAssignment() {
  const { tr } = useI18n();
  const { session } = useAuth();
  const community = useCommunity();
  const [params] = useSearchParams();
  const token = session?.token;
  const [patients, setPatients] = useState([]);
  const [collectors, setCollectors] = useState([]);
  const [unsynced, setUnsynced] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [patientId, setPatientId] = useState(() => params.get('assign') || '');
  const [collectorId, setCollectorId] = useState('');
  const [priority, setPriority] = useState('ROUTINE');
  const [message, setMessage] = useState(null);
  const [assigning, setAssigning] = useState(false);
  const loading = useRef(false);

  async function refresh() {
    if (loading.current) return;
    loading.current = true;
    try {
      const [result, references] = await Promise.all([
        loadWorkflowPatients(token, community.list('registrations')),
        workflowRequest('/api/v1/workflow/references', token),
      ]);
      setPatients(result.patients);
      setUnsynced(result.unsynced);
      setCollectors(references.collectors || []);
      setLoadError('');
    } catch (error) {
      setLoadError(error.message || 'Could not load collection tasks.');
    } finally {
      loading.current = false;
      setLoaded(true);
    }
  }

  useEffect(() => {
    if (!token || !community.ready) return;
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [token, community.ready, community.items]);

  if (!token) return null;

  const available = patients.filter(p => !p.active_assignment);
  const tasks = patients.filter(p => p.active_assignment);
  // Fall back to the first free option once the chosen one is unavailable.
  const patient = available.find(p => p.patient_id === patientId) || available[0];
  const collector = collectors.find(c => c.user_id === collectorId) || collectors[0];

  async function assign(event) {
    event.preventDefault();
    if (assigning || !patient || !collector) return;
    setMessage(null);
    setAssigning(true);
    try {
      await workflowRequest('/api/v1/workflow/assignments', token, {
        patient_id: patient.patient_id, collector_user_id: collector.user_id, priority,
      });
      setMessage({ ok: true, text: `${patient.full_name} (${patient.patient_id}) ${tr('is now assigned to')} ${collector.full_name} (${collector.staff_id}). ${tr('The task is in their New Sample Collection page.')}` });
    } catch (error) {
      setMessage({ ok: false, text: error.message || 'Assignment failed.' });
    }
    // Refresh after failures too: another worker may have assigned this patient.
    await refresh();
    setAssigning(false);
  }

  return <section className="asha-panel asha-assignment" aria-label={tr('Sample Collector Task Assignment')}>
    <div className="asha-panel-heading"><div><h2>{tr('Assign Sample Collection Task')}</h2><p>{tr('Choose a registered patient and the collector who will visit them.')}</p></div>{loaded && !loadError && <span className="asha-count">{available.length} {tr('ready to assign')} · {tasks.length} {tr('in progress')}</span>}</div>
    <ol className="asha-flow">{FLOW.map((step, index) => <li key={step}><b>{index + 1}</b>{tr(step)}</li>)}</ol>
    {loadError && <div className="asha-assign-message error" role="alert"><span>{tr('Could not load collection tasks.')} {tr(loadError)}</span><button type="button" onClick={refresh}>{tr('Try again')}</button></div>}
    {unsynced > 0 && <p className="asha-assign-message error" role="alert">{unsynced} {tr('registered patient(s) could not be sent to the server yet. This page will keep trying.')}</p>}
    {!loaded ? <p className="asha-empty">{tr('Loading patients…')}</p>
      : available.length > 0 && collectors.length > 0 ? <form className="asha-assign-form" onSubmit={assign}>
        <label>{tr('Patient')}<select value={patient.patient_id} onChange={e => setPatientId(e.target.value)}>{available.map(p => <option key={p.patient_id} value={p.patient_id}>{p.patient_id} · {p.full_name} ({p.village})</option>)}</select></label>
        <label>{tr('Collector')}<select value={collector.user_id} onChange={e => setCollectorId(e.target.value)}>{collectors.map(c => <option key={c.user_id} value={c.user_id}>{c.staff_id} · {c.full_name}</option>)}</select></label>
        <label>{tr('Priority')}<select value={priority} onChange={e => setPriority(e.target.value)}><option value="ROUTINE">ROUTINE</option><option value="HIGH">HIGH</option><option value="URGENT">URGENT</option></select></label>
        <button type="submit" className="asha-primary" disabled={assigning}>{tr(assigning ? 'Assigning…' : 'Assign collector')}</button>
      </form>
      : !loadError && <p className="asha-empty">{tr(available.length > 0 ? 'No active sample collectors are available.' : tasks.length > 0 ? 'Every registered patient already has a collection task.' : 'No registered patients yet.')} {available.length === 0 && <Link to="/registration">{tr('Register a new patient')}</Link>}</p>}
    {message && <p role="status" className={'asha-assign-message ' + (message.ok ? 'success' : 'error')}>{message.text}</p>}
    {tasks.length > 0 && <div className="asha-active-tasks">
      <h3>{tr('Active collection tasks')}</h3>
      <ul>{tasks.map(({ patient_id: id, full_name: name, active_assignment: task }) => {
        const [label, done] = PROGRESS[task.status] || [task.status, 2];
        return <li key={id}>
          <span><strong>{id} · {name}</strong><small>{task.assignment_id} · {tr('Collector')}: {task.collector_name} · {task.priority}</small></span>
          <span className="asha-task-progress"><span className="asha-task-bar" aria-hidden="true">{FLOW.map((step, index) => <i key={step} className={index < done ? 'done' : ''} />)}</span><span className={'asha-status ' + (done > 2 ? 'complete' : 'pending')}>{tr(label)}</span></span>
        </li>;
      })}</ul>
    </div>}
  </section>;
}
