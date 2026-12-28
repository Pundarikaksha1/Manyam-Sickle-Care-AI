import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import gsap from 'gsap';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  History,
  Printer,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  TestTube2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from './auth';
import { fetchJsonWithTimeout } from './apiBase';
import { useI18n } from './i18n';
import './collector-workspace.css';

const STEPS = [
  '1. Verify Identity',
  '2. Confirm Consent',
  '3. Verify Assignment',
  '4. Collection Time',
  '5. Sample Condition',
  '6. Generate Sample ID',
  '7. Generate QR Label',
  '8. Save Record',
  '9. Prepare Handover',
];

function BarcodeStrip({ value }) {
  const chars = String(value || 'MSC-SMP-00000000').split('');
  return (
    <div className="col-barcode-strip" aria-label={`Barcode for ${value}`}>
      {chars.map((ch, idx) => {
        const w = ((ch.charCodeAt(0) + idx) % 3) + 1;
        return <span key={idx} style={{ width: `${w}px` }} />;
      })}
    </div>
  );
}

function statusBadgeClass(status) {
  if (['REJECTED_BY_LAB', 'REJECTED'].includes(status)) return 'col-badge red';
  if (['ACCEPTED_BY_LAB', 'IN_PROCESSING', 'COLLECTED', 'RECORDED', 'ACKNOWLEDGED', 'ACCEPTED'].includes(status)) return 'col-badge green';
  if (['TRANSFERRED', 'IDENTITY_VERIFIED', 'PENDING_RECEIPT', 'HIGH'].includes(status)) return 'col-badge blue';
  if (['ASSIGNED', 'PENDING', 'URGENT'].includes(status)) return 'col-badge amber';
  return 'col-badge';
}

const REFRESH_MS = 15000;
const LIVE_VIEWS = ['dashboard', 'patients', 'collect'];
const isOpenTask = task => ['ASSIGNED', 'IDENTITY_VERIFIED'].includes(task.collection_status);

function localDateTimeNow() {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

function createCandidateSampleId() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `MSC-SMP-${hex}`;
}

export default function CollectorWorkspace({ view = 'dashboard' }) {
  const { tr } = useI18n();
  const { session } = useAuth();
  const token = session?.token || '';
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [loading, setLoading] = useState(false);
  const [loadedView, setLoadedView] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [dashboard, setDashboard] = useState({
    counts: {
      assigned_collections: 0,
      pending_collections: 0,
      collected_samples: 0,
      samples_transferred: 0,
      rejected_samples: 0,
    },
    recent_events: [],
  });
  const [patients, setPatients] = useState([]);
  const [references, setReferences] = useState({ phcs: [], laboratories: [], collectors: [], lab_technicians: [] });
  const [historyData, setHistoryData] = useState({ items: [], total: 0, page: 1, page_size: 10, total_pages: 1 });
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [profile, setProfile] = useState(null);

  // Assigned Patients filters
  const [patientSearch, setPatientSearch] = useState('');
  const [patientStatusFilter, setPatientStatusFilter] = useState('ALL');
  const [patientPriorityFilter, setPatientPriorityFilter] = useState('ALL');

  // 9-step Guided Collection State
  const [wizardStep, setWizardStep] = useState(0);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState(() => params.get('assignment') || '');
  const [identityMethod, setIdentityMethod] = useState('Demographic match with patient & village household card');
  const [consentConfirmedCheck, setConsentConfirmedCheck] = useState(false);
  const [assignmentConfirmedCheck, setAssignmentConfirmedCheck] = useState(false);
  const [collectionTimestamp, setCollectionTimestamp] = useState(localDateTimeNow);
  const [collectionLocation, setCollectionLocation] = useState('');
  const [sampleType, setSampleType] = useState('Peripheral Venous Blood (EDTA)');
  const [volumeMl, setVolumeMl] = useState('2.0');
  const [sampleCondition, setSampleCondition] = useState('GOOD');
  const [collectorNotes, setCollectorNotes] = useState('');
  const [generatedSampleId, setGeneratedSampleId] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [savedSample, setSavedSample] = useState(null);
  const [wizardMsg, setWizardMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Sample Identification State
  const [identSampleId, setIdentSampleId] = useState(() => params.get('sample') || '');
  const [sampleDetail, setSampleDetail] = useState(null);

  // History Filters & Pagination
  const [histQuery, setHistQuery] = useState('');
  const [histStatus, setHistStatus] = useState('ALL');
  const [histVillage, setHistVillage] = useState('ALL');
  const [histPage, setHistPage] = useState(1);

  // Sample Transfer State
  const [transferSampleId, setTransferSampleId] = useState(() => params.get('sample') || '');
  const [transferLabId, setTransferLabId] = useState('');
  const [transferTechId, setTransferTechId] = useState('');
  const [transferredAt, setTransferredAt] = useState(localDateTimeNow);
  const [handoverNotes, setHandoverNotes] = useState('');
  const [transferMsg, setTransferMsg] = useState('');
  const [transferDetail, setTransferDetail] = useState(null);

  const cardsRef = useRef(null);

  async function apiGet(path) {
    const { response, data } = await fetchJsonWithTimeout(path, {
      headers: { Authorization: `Bearer ${token}` },
    }, 12000);
    if (!response.ok) throw new Error(data.detail || `Request failed (HTTP ${response.status})`);
    return data;
  }

  async function apiPost(path, body = {}) {
    const { response, data } = await fetchJsonWithTimeout(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }, 12000);
    if (!response.ok) throw new Error(data.detail || `Request failed (HTTP ${response.status})`);
    return data;
  }

  // Pick up tasks assigned by ASHA workers while the page is open.
  useEffect(() => {
    if (!token || !LIVE_VIEWS.includes(view)) return;
    const timer = setInterval(() => { if (!document.hidden) setRefreshTick(tick => tick + 1); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [token, view]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    if (loadedView !== view) {
      setLoading(true);
      setErrorMsg('');
    }

    const load = async () => {
      try {
        if (view === 'dashboard') {
          const [dash, notif, tasks] = await Promise.all([
            apiGet('/api/v1/collector/dashboard'),
            apiGet('/api/v1/collector/notifications'),
            apiGet('/api/v1/collector/assigned-patients'),
          ]);
          if (!alive) return;
          setDashboard(dash);
          setPatients(tasks.patients || []);
          setUnreadCount(notif.unread_count || 0);
        } else if (view === 'patients') {
          const qs = new URLSearchParams();
          if (patientSearch.trim()) qs.set('q', patientSearch.trim());
          if (patientStatusFilter !== 'ALL') qs.set('status', patientStatusFilter);
          if (patientPriorityFilter !== 'ALL') qs.set('priority', patientPriorityFilter);
          const res = await apiGet(`/api/v1/collector/assigned-patients?${qs.toString()}`);
          if (alive) setPatients(res.patients || []);
        } else if (view === 'collect') {
          const res = await apiGet('/api/v1/collector/assigned-patients');
          if (!alive) return;
          const rows = res.patients || [];
          setPatients(rows);
          const open = rows.filter(isOpenTask);
          const has = id => open.some(r => r.assignment_id === id);
          const requested = params.get('assignment');
          setSelectedAssignmentId(cur => (savedSample || has(cur)) ? cur : has(requested) ? requested : open[0]?.assignment_id || '');
        } else if (view === 'identification') {
          const hist = await apiGet('/api/v1/collector/history?page=1&page_size=50');
          if (!alive) return;
          setHistoryData(hist);
          const target = params.get('sample') || identSampleId || hist.items?.[0]?.sample_id || '';
          if (target) setIdentSampleId(target);
        } else if (view === 'history') {
          const qs = new URLSearchParams({ page: String(histPage), page_size: '8' });
          if (histQuery.trim()) qs.set('q', histQuery.trim());
          if (histStatus !== 'ALL') qs.set('status', histStatus);
          if (histVillage !== 'ALL') qs.set('village', histVillage);
          const hist = await apiGet(`/api/v1/collector/history?${qs.toString()}`);
          if (alive) setHistoryData(hist);
        } else if (view === 'transfer') {
          const [hist, refs] = await Promise.all([
            apiGet('/api/v1/collector/history?page=1&page_size=50'),
            apiGet('/api/v1/workflow/references'),
          ]);
          if (!alive) return;
          setHistoryData(hist);
          setReferences(refs);
          if (refs.laboratories?.[0]?.lab_id) setTransferLabId(cur => cur || refs.laboratories[0].lab_id);
          if (refs.lab_technicians?.[0]?.user_id) setTransferTechId(cur => cur || refs.lab_technicians[0].user_id);
          const ready = hist.items?.find(i => i.current_status === 'COLLECTED')?.sample_id || hist.items?.[0]?.sample_id || '';
          const target = params.get('sample') || transferSampleId || ready;
          if (target) setTransferSampleId(target);
        } else if (view === 'notifications') {
          const notif = await apiGet('/api/v1/collector/notifications');
          if (!alive) return;
          setNotifications(notif.notifications || []);
          setUnreadCount(notif.unread_count || 0);
        } else if (view === 'profile') {
          const prof = await apiGet('/api/v1/collector/profile');
          if (alive) setProfile(prof.profile);
        }
        if (alive) { setErrorMsg(''); setLoadedView(view); }
      } catch (err) {
        if (alive) setErrorMsg(err.message || 'Could not load collector data.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    load();
    return () => { alive = false; };
  }, [token, view, patientSearch, patientStatusFilter, patientPriorityFilter, histQuery, histStatus, histVillage, histPage, refreshTick]);

  useEffect(() => {
    if (!token || view !== 'identification' || !identSampleId) return;
    apiGet(`/api/v1/collector/samples/${encodeURIComponent(identSampleId)}`)
      .then(setSampleDetail)
      .catch(err => setErrorMsg(err.message));
  }, [token, view, identSampleId]);

  useEffect(() => {
    if (!token || view !== 'transfer' || !transferSampleId) return;
    apiGet(`/api/v1/collector/samples/${encodeURIComponent(transferSampleId)}`)
      .then(setTransferDetail)
      .catch(() => setTransferDetail(null));
  }, [token, view, transferSampleId]);

  useEffect(() => {
    if (view !== 'dashboard' || !cardsRef.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('.col-stat', { opacity: 0, y: 10, duration: 0.3, stagger: 0.05, ease: 'power2.out', clearProps: 'transform' });
    }, cardsRef);
    return () => ctx.revert();
  }, [view]);

  const activeAssignment = patients.find(p => p.assignment_id === selectedAssignmentId) || null;
  useEffect(() => {
    if (activeAssignment && !collectionLocation) {
      setCollectionLocation(`${activeAssignment.village} · ${activeAssignment.phc_name}`);
    }
  }, [activeAssignment?.assignment_id]);

  function resetWizard(assignmentId = '') {
    setSelectedAssignmentId(assignmentId);
    setSavedSample(null);
    setWizardStep(0);
    setWizardMsg('');
    setConsentConfirmedCheck(false);
    setAssignmentConfirmedCheck(false);
    setCollectionTimestamp(localDateTimeNow());
    setCollectionLocation('');
    setCollectorNotes('');
    setGeneratedSampleId('');
    setIdempotencyKey(crypto.randomUUID());
  }

  function startCollection(assignmentId) {
    if (savedSample || assignmentId !== selectedAssignmentId) resetWizard(assignmentId);
    navigate(`/collect?assignment=${encodeURIComponent(assignmentId)}`);
  }

  // The workspace stays mounted between pages: clear a finished collection on
  // leaving so the next visit starts with the next task.
  useEffect(() => {
    if (view !== 'collect' && savedSample) resetWizard();
  }, [view]);

  const openTasks = patients.filter(isOpenTask);
  const noTasks = loadedView !== view ? (!errorMsg && <p className="col-empty">{tr('Loading live records…')}</p>) : (
    <div className="col-empty">
      <strong>{tr('No collection tasks are assigned to you yet.')}</strong>
      <p>{tr('You are signed in as')} <b>{session?.fullName} ({session?.staffId})</b>. {tr('Ask the ASHA worker to open Assign Sample Collection Task on their dashboard and choose this name. New tasks appear here automatically.')}</p>
      <button type="button" className="col-btn col-btn-secondary" onClick={() => setRefreshTick(tick => tick + 1)}>{tr('Check again')}</button>
    </div>
  );

  async function handleVerifyIdentityStep() {
    if (!activeAssignment) return;
    setWizardMsg('');
    setSubmitting(true);
    try {
      await apiPost(`/api/v1/collector/assignments/${encodeURIComponent(activeAssignment.assignment_id)}/verify`, {
        identity_method: identityMethod,
      });
      const updated = await apiGet('/api/v1/collector/assigned-patients');
      setPatients(updated.patients || []);
      setWizardStep(3);
    } catch (err) {
      setWizardMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveCollection() {
    if (!activeAssignment) return;
    setWizardMsg('');
    setSubmitting(true);
    try {
      if (activeAssignment.collection_status === 'ASSIGNED') {
        await apiPost(`/api/v1/collector/assignments/${encodeURIComponent(activeAssignment.assignment_id)}/verify`, {
          identity_method: identityMethod,
        });
      }
      const res = await apiPost('/api/v1/collector/collections', {
        assignment_id: activeAssignment.assignment_id,
        collection_timestamp: collectionTimestamp,
        collection_location: collectionLocation || activeAssignment.village,
        sample_type: sampleType,
        volume_ml: Number(volumeMl) || 2.0,
        sample_condition: sampleCondition,
        collector_notes: collectorNotes,
        identity_verification_method: identityMethod,
        requested_sample_id: generatedSampleId || undefined,
        idempotency_key: idempotencyKey,
      });
      setSavedSample(res.sample);
      setPatients(old => old.map(p => p.assignment_id === activeAssignment.assignment_id ? { ...p, collection_status: 'COLLECTED', sample_id: res.sample.sample_id } : p));
      setWizardStep(8);
      setWizardMsg(res.sample.duplicate_prevented ? 'Existing collection record returned (duplicate prevented).' : `Collection ${res.sample.sample_id} saved.`);
    } catch (err) {
      setWizardMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmTransfer(event) {
    event.preventDefault();
    if (!transferSampleId || !transferLabId || !transferTechId) return;
    setTransferMsg('');
    setSubmitting(true);
    try {
      const res = await apiPost('/api/v1/collector/transfers', {
        sample_id: transferSampleId,
        laboratory_id: transferLabId,
        receiving_technician_user_id: transferTechId,
        transferred_at: transferredAt,
        handover_notes: handoverNotes,
      });
      setTransferMsg(`Handover recorded (${res.transfer.transfer_id}). Awaiting authorized laboratory receipt acknowledgement.`);
      const [hist, detail] = await Promise.all([
        apiGet('/api/v1/collector/history?page=1&page_size=50'),
        apiGet(`/api/v1/collector/samples/${encodeURIComponent(transferSampleId)}`),
      ]);
      setHistoryData(hist);
      setTransferDetail(detail);
    } catch (err) {
      setTransferMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkRead(id) {
    try {
      await apiPost(`/api/v1/collector/notifications/${encodeURIComponent(id)}/read`);
      const notif = await apiGet('/api/v1/collector/notifications');
      setNotifications(notif.notifications || []);
      setUnreadCount(notif.unread_count || 0);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  if (view === 'dashboard') {
    const c = dashboard.counts;
    const stats = [
      [Users, c.assigned_collections, 'Assigned Collections', false],
      [Clock, c.pending_collections, 'Pending Collections', false],
      [TestTube2, c.collected_samples, 'Collected Samples', false],
      [Send, c.samples_transferred, 'Samples Transferred', false],
      [AlertTriangle, c.rejected_samples, 'Rejected Samples', c.rejected_samples > 0],
    ];
    return (
      <div className="col-page">
        <header className="col-header">
          <div>
            <span className="col-eyebrow">{tr('SAMPLE COLLECTOR PORTAL')}</span>
            <h1>{tr('Sample Collector Dashboard')}</h1>
            <p>{tr('Track assigned patients, sterile sample collection, QR labelling, and laboratory chain-of-custody transfers.')}</p>
          </div>
          <Link className="col-btn" to="/collect">
            <TestTube2 size={17} aria-hidden="true" />
            {tr('Start New Collection')}
          </Link>
        </header>

        {errorMsg && <div className="col-alert-box" role="alert"><AlertTriangle size={18} /><span>{errorMsg}</span></div>}

        <section className="col-stats" ref={cardsRef} aria-label={tr('Collection statistics')}>
          {stats.map(([Icon, val, label, isAlert]) => (
            <article className={`col-stat${isAlert ? ' is-alert' : ''}`} key={label}>
              <span className="col-stat-icon"><Icon size={20} aria-hidden="true" /></span>
              <strong data-testid={`stat-${label.toLowerCase().replace(/\s+/g, '-')}`}>{val}</strong>
              <span>{tr(label)}</span>
            </article>
          ))}
        </section>

        <section className="col-card" style={{ marginBottom: '18px' }} aria-label={tr('Tasks waiting for collection')}>
          <div className="col-card-head">
            <div>
              <h2>{tr('Tasks waiting for collection')}</h2>
              <p>{tr('Patients assigned to you by ASHA workers and PHC staff.')}</p>
            </div>
          </div>
          {openTasks.length === 0 ? noTasks : (
            <ul className="col-task-list">{openTasks.map(task => (
              <li key={task.assignment_id}>
                <span><strong>{task.patient_name} · {task.patient_id}</strong><small>{task.village} · {task.phc_name} · {tr('Assigned')} {task.assigned_date}</small></span>
                <span className={statusBadgeClass(task.priority)}>{task.priority}</span>
                <button type="button" className="col-btn" onClick={() => startCollection(task.assignment_id)}>{tr('Collect Sample')}</button>
              </li>
            ))}</ul>
          )}
        </section>

        <section className="col-card">
          <div className="col-card-head">
            <div>
              <h2>{tr('Recent Chain-of-Custody Activity')}</h2>
              <p>{tr('Live database events for your assigned collections and laboratory handovers.')}</p>
            </div>
            <Link className="col-btn col-btn-secondary" to="/assigned-patients">
              {tr('View Assigned Patients')}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {loading ? <p>{tr('Loading live records…')}</p> : dashboard.recent_events?.length ? (
            <div className="col-timeline">
              {dashboard.recent_events.map(ev => (
                <div className="col-timeline-item" key={ev.event_id}>
                  <strong>{ev.event_type} · {ev.to_status}</strong>
                  <span>{ev.sample_id || ev.assignment_id} — {ev.notes || 'Recorded'}</span>
                  <div><small>{ev.created_at}</small></div>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ color: '#4b6358', fontSize: '.84rem', margin: 0 }}>
              {tr('No collection activity recorded in the database yet. Assigned patient tasks will appear once an ASHA worker or PHC assigns a consented patient.')}
            </p>
          )}
        </section>
      </div>
    );
  }

  if (view === 'patients') {
    return (
      <div className="col-page">
        <header className="col-header">
          <div>
            <span className="col-eyebrow">{tr('AUTHORIZATION-SCOPED QUEUE')}</span>
            <h1>{tr('Assigned Patients')}</h1>
            <p>{tr('Viewing only patients formally assigned to your collector profile.')}</p>
          </div>
        </header>

        {errorMsg && <div className="col-alert-box" role="alert"><AlertTriangle size={18} /><span>{errorMsg}</span></div>}

        <section className="col-card">
          <div className="col-filters">
            <label className="col-search">
              <Search size={16} aria-hidden="true" />
              <input
                value={patientSearch}
                onChange={e => setPatientSearch(e.target.value)}
                placeholder={tr('Search Patient ID, name, or village')}
                aria-label={tr('Search assigned patients')}
              />
            </label>
            <select aria-label={tr('Collection status')} value={patientStatusFilter} onChange={e => setPatientStatusFilter(e.target.value)}>
              <option value="ALL">{tr('All statuses')}</option>
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="IDENTITY_VERIFIED">IDENTITY_VERIFIED</option>
              <option value="COLLECTED">COLLECTED</option>
              <option value="TRANSFERRED">TRANSFERRED</option>
              <option value="REJECTED_BY_LAB">REJECTED_BY_LAB</option>
            </select>
            <select aria-label={tr('Priority')} value={patientPriorityFilter} onChange={e => setPatientPriorityFilter(e.target.value)}>
              <option value="ALL">{tr('All priorities')}</option>
              <option value="URGENT">URGENT</option>
              <option value="HIGH">HIGH</option>
              <option value="ROUTINE">ROUTINE</option>
            </select>
          </div>

          {patients.length === 0 && !patientSearch.trim() && patientStatusFilter === 'ALL' && patientPriorityFilter === 'ALL' ? noTasks : patients.length === 0 ? (
            <p style={{ color: '#4b6358', fontSize: '.85rem' }}>{tr('No assigned patients found matching these criteria.')}</p>
          ) : (
            <div className="col-table-wrap">
              <table className="col-table">
                <thead>
                  <tr>
                    <th>{tr('Patient ID')}</th>
                    <th>{tr('Patient Name')}</th>
                    <th>{tr('Village')}</th>
                    <th>{tr('PHC')}</th>
                    <th>{tr('Consent')}</th>
                    <th>{tr('Collection Status')}</th>
                    <th>{tr('Assigned Date')}</th>
                    <th>{tr('Priority')}</th>
                    <th>{tr('Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {patients.map(p => (
                    <tr key={p.assignment_id}>
                      <td><strong>{p.patient_id}</strong></td>
                      <td>{p.patient_name}</td>
                      <td>{p.village}</td>
                      <td>{p.phc_name}</td>
                      <td><span className={statusBadgeClass(p.consent_status)}>{p.consent_status}</span></td>
                      <td><span className={statusBadgeClass(p.collection_status)}>{p.collection_status}</span></td>
                      <td>{p.assigned_date}</td>
                      <td><span className={statusBadgeClass(p.priority)}>{p.priority}</span></td>
                      <td>
                        {isOpenTask(p) ? (
                          <button
                            type="button"
                            className="col-btn"
                            onClick={() => startCollection(p.assignment_id)}
                          >
                            {tr('Collect Sample')}
                          </button>
                        ) : p.sample_id ? (
                          <Link className="col-btn col-btn-secondary" to={`/sample-identification?sample=${encodeURIComponent(p.sample_id)}`}>
                            {p.sample_id}
                          </Link>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (view === 'collect') {
    return (
      <div className="col-page">
        <header className="col-header">
          <div>
            <span className="col-eyebrow">{tr('9-STEP GUIDED WORKFLOW')}</span>
            <h1>{tr('New Sample Collection')}</h1>
            <p>{tr('Follow every verification step before generating the non-PII Sample ID and saving the record.')}</p>
          </div>
        </header>

        <div className="col-stepper" aria-label={tr('Collection steps')}>
          {STEPS.map((label, idx) => (
            <div key={label} className={`col-step${idx === wizardStep ? ' active' : idx < wizardStep ? ' done' : ''}`}>
              <b>{idx < wizardStep ? '✓' : idx + 1}</b>
              <span>{tr(label.replace(/^\d+\.\s*/, ''))}</span>
            </div>
          ))}
        </div>

        {errorMsg && <div className="col-alert-box" role="alert"><AlertTriangle size={18} /><span>{errorMsg}</span></div>}
        {wizardMsg && <div className={savedSample ? 'col-info-box' : 'col-alert-box'} role="status"><span>{wizardMsg}</span></div>}

        <section className="col-card">
          {openTasks.length === 0 && !savedSample ? noTasks : (
            <>
              <div style={{ marginBottom: '16px' }}>
                <label className="col-field">
                  <span>{tr('Assigned Collection Task')}</span>
                  <select
                    value={selectedAssignmentId}
                    onChange={e => resetWizard(e.target.value)}
                    disabled={Boolean(savedSample)}
                  >
                    <option value="">{tr('Select assigned patient task…')}</option>
                    {openTasks.map(p => (
                      <option key={p.assignment_id} value={p.assignment_id}>
                        {p.patient_id} · {p.patient_name} ({p.village}) · {p.collection_status}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {activeAssignment && wizardStep === 0 && (
                <div>
                  <h2>{tr('Step 1: Verify Patient Identity')}</h2>
                  <p style={{ fontSize: '.84rem', color: '#4b6358' }}>
                    {tr('Patient')}: <strong>{activeAssignment.patient_name}</strong> ({activeAssignment.patient_id}) · {tr('Village')}: {activeAssignment.village}
                  </p>
                  <label className="col-field" style={{ maxWidth: '460px', marginBottom: '14px' }}>
                    <span>{tr('Identity Verification Method')}</span>
                    <select value={identityMethod} onChange={e => setIdentityMethod(e.target.value)}>
                      <option value="Demographic match with patient & village household card">{tr('Demographic match with patient & village household card')}</option>
                      <option value="Government photo ID visual check (no number stored)">{tr('Government photo ID visual check (no number stored)')}</option>
                      <option value="ASHA worker in-person witness verification">{tr('ASHA worker in-person witness verification')}</option>
                    </select>
                  </label>
                  <button type="button" className="col-btn" onClick={() => setWizardStep(1)}>{tr('Identity Verified · Continue')}</button>
                </div>
              )}

              {activeAssignment && wizardStep === 1 && (
                <div>
                  <h2>{tr('Step 2: Confirm Recorded Consent')}</h2>
                  <p style={{ fontSize: '.84rem', color: '#4b6358' }}>
                    {tr('Consent status recorded by ASHA/PHC')}:{' '}
                    <span className={statusBadgeClass(activeAssignment.consent_status)}>{activeAssignment.consent_status}</span>
                  </p>
                  {activeAssignment.consent_status !== 'RECORDED' ? (
                    <div className="col-alert-box" role="alert">
                      <AlertTriangle size={18} />
                      <span>{tr('Consent is NOT recorded for this patient. Collectors cannot modify consent or proceed without ASHA/PHC consent recording.')}</span>
                    </div>
                  ) : (
                    <>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '12px 0', fontSize: '.84rem' }}>
                        <input type="checkbox" checked={consentConfirmedCheck} onChange={e => setConsentConfirmedCheck(e.target.checked)} />
                        {tr('I confirm informed screening consent is recorded and verified for this collection.')}
                      </label>
                      <div style={{ display: 'flex', gap: '10px' }}>
                        <button type="button" className="col-btn col-btn-secondary" onClick={() => setWizardStep(0)}>{tr('Back')}</button>
                        <button type="button" className="col-btn" disabled={!consentConfirmedCheck} onClick={() => setWizardStep(2)}>{tr('Consent Confirmed · Continue')}</button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeAssignment && wizardStep === 2 && (
                <div>
                  <h2>{tr('Step 3: Verify Collection Assignment')}</h2>
                  <p style={{ fontSize: '.84rem', color: '#4b6358' }}>
                    {tr('Assignment ID')}: <strong>{activeAssignment.assignment_id}</strong> · {tr('PHC')}: {activeAssignment.phc_name} · {tr('Priority')}: {activeAssignment.priority}
                  </p>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '12px 0', fontSize: '.84rem' }}>
                    <input type="checkbox" checked={assignmentConfirmedCheck} onChange={e => setAssignmentConfirmedCheck(e.target.checked)} />
                    {tr('I verify this collection task is assigned to my collector account.')}
                  </label>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="button" className="col-btn col-btn-secondary" onClick={() => setWizardStep(1)}>{tr('Back')}</button>
                    <button type="button" className="col-btn" disabled={!assignmentConfirmedCheck || submitting} onClick={handleVerifyIdentityStep}>
                      {submitting ? tr('Verifying…') : tr('Lock Verification & Continue')}
                    </button>
                  </div>
                </div>
              )}

              {activeAssignment && wizardStep === 3 && (
                <div>
                  <h2>{tr('Step 4: Record Collection Date & Time')}</h2>
                  <div className="col-form-grid" style={{ maxWidth: '580px', marginBottom: '14px' }}>
                    <label className="col-field">
                      <span>{tr('Collection Date & Time')}</span>
                      <input type="datetime-local" value={collectionTimestamp} onChange={e => setCollectionTimestamp(e.target.value)} required />
                    </label>
                    <label className="col-field">
                      <span>{tr('Collection Location')}</span>
                      <input value={collectionLocation} onChange={e => setCollectionLocation(e.target.value)} placeholder={activeAssignment.village} required />
                    </label>
                  </div>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="button" className="col-btn col-btn-secondary" onClick={() => setWizardStep(2)}>{tr('Back')}</button>
                    <button type="button" className="col-btn" disabled={!collectionTimestamp || !collectionLocation.trim()} onClick={() => setWizardStep(4)}>{tr('Continue')}</button>
                  </div>
                </div>
              )}

              {activeAssignment && wizardStep === 4 && (
                <div>
                  <h2>{tr('Step 5: Record Sample Details & Condition')}</h2>
                  <div className="col-form-grid" style={{ marginBottom: '14px' }}>
                    <label className="col-field">
                      <span>{tr('Sample Type')}</span>
                      <select value={sampleType} onChange={e => setSampleType(e.target.value)}>
                        <option value="Peripheral Venous Blood (EDTA)">{tr('Peripheral Venous Blood (EDTA)')}</option>
                        <option value="Capillary Heel/Finger Prick Smear">{tr('Capillary Heel/Finger Prick Smear')}</option>
                      </select>
                    </label>
                    <label className="col-field">
                      <span>{tr('Estimated Volume (mL)')}</span>
                      <input type="number" min="0.5" max="10" step="0.5" value={volumeMl} onChange={e => setVolumeMl(e.target.value)} />
                    </label>
                    <label className="col-field">
                      <span>{tr('Sample Condition')}</span>
                      <select value={sampleCondition} onChange={e => setSampleCondition(e.target.value)}>
                        <option value="GOOD">GOOD</option>
                        <option value="ADEQUATE">ADEQUATE</option>
                        <option value="LOW_VOLUME">LOW_VOLUME</option>
                        <option value="HEMOLYZED_RISK">HEMOLYZED_RISK</option>
                        <option value="CLOTTED_RISK">CLOTTED_RISK</option>
                      </select>
                    </label>
                    <label className="col-field">
                      <span>{tr('Collection Notes')}</span>
                      <input value={collectorNotes} onChange={e => setCollectorNotes(e.target.value)} placeholder={tr('Optional tube or cold-chain notes')} />
                    </label>
                  </div>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="button" className="col-btn col-btn-secondary" onClick={() => setWizardStep(3)}>{tr('Back')}</button>
                    <button type="button" className="col-btn" onClick={() => setWizardStep(5)}>{tr('Continue')}</button>
                  </div>
                </div>
              )}

              {activeAssignment && wizardStep === 5 && (
                <div>
                  <h2>{tr('Step 6: Generate Unique Sample ID')}</h2>
                  <p style={{ fontSize: '.84rem', color: '#4b6358' }}>
                    {tr('Patient ID')} ({activeAssignment.patient_id}) {tr('and Sample ID must remain distinct. Format: MSC-SMP-XXXXXXXX.')}
                  </p>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap' }}>
                    <button type="button" className="col-btn" onClick={() => setGeneratedSampleId(createCandidateSampleId())}>
                      {tr('Generate Unique Sample ID')}
                    </button>
                    {generatedSampleId && <strong data-testid="generated-sample-id" style={{ fontSize: '1.15rem', color: '#14532d' }}>{generatedSampleId}</strong>}
                  </div>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="button" className="col-btn col-btn-secondary" onClick={() => setWizardStep(4)}>{tr('Back')}</button>
                    <button type="button" className="col-btn" disabled={!generatedSampleId} onClick={() => setWizardStep(6)}>{tr('Continue to QR Label')}</button>
                  </div>
                </div>
              )}

              {activeAssignment && wizardStep === 6 && (
                <div>
                  <h2>{tr('Step 7: Preview Non-PII QR & Barcode Label')}</h2>
                  <div className="col-info-box" style={{ marginBottom: '14px' }}>
                    <ShieldCheck size={18} />
                    <span>{tr('QR payload encodes only an opaque signed sample reference. No patient name, village, age, or personal identifier is stored inside the QR code.')}</span>
                  </div>
                  <div className="col-label-sheet" style={{ marginBottom: '16px' }}>
                    <div>
                      <p><strong>{tr('Sample ID')}:</strong> {generatedSampleId}</p>
                      <p><strong>{tr('Assignment ID')}:</strong> {activeAssignment.assignment_id}</p>
                      <p><strong>{tr('Collection Time')}:</strong> {collectionTimestamp}</p>
                      <p><strong>{tr('Location')}:</strong> {collectionLocation}</p>
                      <BarcodeStrip value={generatedSampleId} />
                    </div>
                    <div className="col-qr-box">
                      <QRCodeSVG value={`MSC-QR:${generatedSampleId}:PREVIEW`} size={112} level="M" bgColor="#ffffff" fgColor="#14532d" />
                      <small>{generatedSampleId}</small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="button" className="col-btn col-btn-secondary" onClick={() => setWizardStep(5)}>{tr('Back')}</button>
                    <button type="button" className="col-btn" onClick={() => setWizardStep(7)}>{tr('Label Verified · Continue to Save')}</button>
                  </div>
                </div>
              )}

              {activeAssignment && wizardStep === 7 && (
                <div>
                  <h2>{tr('Step 8: Save Sample Collection Record')}</h2>
                  <p style={{ fontSize: '.84rem', color: '#4b6358' }}>
                    {tr('Review details before committing to SQLite. Duplicate submissions for the same assignment or idempotency key are blocked by the server.')}
                  </p>
                  <ul style={{ fontSize: '.84rem', lineHeight: 1.7 }}>
                    <li><strong>{tr('Sample ID')}:</strong> {generatedSampleId}</li>
                    <li><strong>{tr('Patient ID')}:</strong> {activeAssignment.patient_id}</li>
                    <li><strong>{tr('Condition')}:</strong> {sampleCondition} · {volumeMl} mL</li>
                    <li><strong>{tr('Collected At')}:</strong> {collectionTimestamp}</li>
                  </ul>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button type="button" className="col-btn col-btn-secondary" onClick={() => setWizardStep(6)} disabled={submitting}>{tr('Back')}</button>
                    <button type="button" className="col-btn" onClick={handleSaveCollection} disabled={submitting}>
                      {submitting ? tr('Saving Record…') : tr('Save Collection Record')}
                    </button>
                  </div>
                </div>
              )}

              {savedSample && wizardStep === 8 && (
                <div>
                  <h2>{tr('Step 9: Prepare Sample Handover to Laboratory')}</h2>
                  <div className="col-label-sheet" style={{ marginBottom: '16px' }}>
                    <div>
                      <p><strong>{tr('Saved Sample ID')}:</strong> {savedSample.sample_id}</p>
                      <p><strong>{tr('Patient ID')}:</strong> {savedSample.patient_id}</p>
                      <p><strong>{tr('QR Reference Token')}:</strong> <code>{savedSample.qr_token}</code></p>
                      <p><strong>{tr('Status')}:</strong> <span className={statusBadgeClass(savedSample.status)}>{savedSample.status}</span></p>
                      <BarcodeStrip value={savedSample.sample_id} />
                    </div>
                    <div className="col-qr-box" data-testid="saved-sample-qr">
                      <QRCodeSVG value={savedSample.qr_token} size={120} level="M" bgColor="#ffffff" fgColor="#14532d" />
                      <small>{tr('Opaque Reference Only')}</small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <Link className="col-btn" to={`/sample-transfer?sample=${encodeURIComponent(savedSample.sample_id)}`}>
                      <Send size={16} aria-hidden="true" />
                      {tr('Proceed to Sample Transfer')}
                    </Link>
                    <button type="button" className="col-btn col-btn-secondary" onClick={() => window.print()}>
                      <Printer size={16} aria-hidden="true" />
                      {tr('Print Label')}
                    </button>
                    {openTasks.length > 0 && <button type="button" className="col-btn col-btn-secondary" onClick={() => startCollection(openTasks[0].assignment_id)}>{tr('Start next collection')}</button>}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    );
  }

  if (view === 'identification') {
    return (
      <div className="col-page">
        <header className="col-header">
          <div>
            <span className="col-eyebrow">{tr('BARCODE & QR IDENTIFICATION')}</span>
            <h1>{tr('Sample Identification')}</h1>
            <p>{tr('View printable sample tags carrying only non-sensitive sample reference QR codes.')}</p>
          </div>
        </header>

        <section className="col-card">
          <label className="col-field" style={{ maxWidth: '460px', marginBottom: '18px' }}>
            <span>{tr('Select Collected Sample')}</span>
            <select value={identSampleId} onChange={e => setIdentSampleId(e.target.value)}>
              <option value="">{tr('Select a sample…')}</option>
              {(historyData.items || []).map(item => (
                <option key={item.sample_id} value={item.sample_id}>
                  {item.sample_id} · {item.patient_id} ({item.current_status})
                </option>
              ))}
            </select>
          </label>

          {!sampleDetail ? (
            <p style={{ color: '#4b6358', fontSize: '.85rem' }}>{tr('No collected samples available yet.')}</p>
          ) : (
            <div className="col-label-sheet" data-testid="sample-identification-card">
              <div>
                <p><strong>{tr('Sample ID')}:</strong> {sampleDetail.sample_id}</p>
                <p><strong>{tr('Patient ID')}:</strong> {sampleDetail.patient_id}</p>
                <p><strong>{tr('Collection Date & Time')}:</strong> {sampleDetail.collection_timestamp}</p>
                <p><strong>{tr('Collection Location')}:</strong> {sampleDetail.collection_location}</p>
                <p><strong>{tr('Collector ID')}:</strong> {sampleDetail.collector_staff_id} ({sampleDetail.collector_name})</p>
                <p><strong>{tr('Sample Status')}:</strong> <span className={statusBadgeClass(sampleDetail.status)}>{sampleDetail.status}</span></p>
                <p><strong>{tr('QR Token')}:</strong> <code>{sampleDetail.qr_token}</code></p>
                <BarcodeStrip value={sampleDetail.sample_id} />
              </div>
              <div className="col-qr-box">
                <QRCodeSVG value={sampleDetail.qr_token} size={132} level="M" bgColor="#ffffff" fgColor="#14532d" />
                <small>{tr('Non-PII Reference QR')}</small>
                <button type="button" className="col-btn col-btn-secondary" onClick={() => window.print()}>
                  <Printer size={15} aria-hidden="true" />
                  {tr('Print Tag')}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (view === 'history') {
    const villages = Array.from(new Set((historyData.items || []).map(i => i.village).filter(Boolean)));
    return (
      <div className="col-page">
        <header className="col-header">
          <div>
            <span className="col-eyebrow">{tr('PERSONAL AUDITABLE LEDGER')}</span>
            <h1>{tr('Collection History')}</h1>
            <p>{tr('Search, filter, and paginate samples collected under your collector account.')}</p>
          </div>
        </header>

        <section className="col-card">
          <div className="col-filters">
            <label className="col-search">
              <Search size={16} aria-hidden="true" />
              <input value={histQuery} onChange={e => { setHistQuery(e.target.value); setHistPage(1); }} placeholder={tr('Search Sample ID, Patient ID, or village')} aria-label={tr('Search collection history')} />
            </label>
            <select aria-label={tr('Status filter')} value={histStatus} onChange={e => { setHistStatus(e.target.value); setHistPage(1); }}>
              <option value="ALL">{tr('All statuses')}</option>
              <option value="COLLECTED">COLLECTED</option>
              <option value="TRANSFERRED">TRANSFERRED</option>
              <option value="RECEIVED_BY_LAB">RECEIVED_BY_LAB</option>
              <option value="ACCEPTED_BY_LAB">ACCEPTED_BY_LAB</option>
              <option value="REJECTED_BY_LAB">REJECTED_BY_LAB</option>
              <option value="IN_PROCESSING">IN_PROCESSING</option>
            </select>
            <select aria-label={tr('Village filter')} value={histVillage} onChange={e => { setHistVillage(e.target.value); setHistPage(1); }}>
              <option value="ALL">{tr('All villages')}</option>
              {villages.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>

          {historyData.items?.length === 0 ? (
            <p style={{ color: '#4b6358', fontSize: '.85rem' }}>{tr('No matching collection records found.')}</p>
          ) : (
            <div className="col-table-wrap">
              <table className="col-table">
                <thead>
                  <tr>
                    <th>{tr('Sample ID')}</th>
                    <th>{tr('Patient ID')}</th>
                    <th>{tr('Collection Date')}</th>
                    <th>{tr('Village')}</th>
                    <th>{tr('Laboratory')}</th>
                    <th>{tr('Current Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {historyData.items.map(item => (
                    <tr key={item.sample_id}>
                      <td><strong>{item.sample_id}</strong></td>
                      <td>{item.patient_id}</td>
                      <td>{item.collection_timestamp}</td>
                      <td>{item.village}</td>
                      <td>{item.lab_name || tr('Not transferred yet')}</td>
                      <td><span className={statusBadgeClass(item.current_status)}>{item.current_status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="col-pagination">
            <span>{tr('Total records')}: {historyData.total} · {tr('Page')} {historyData.page} / {historyData.total_pages}</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="col-btn col-btn-secondary" disabled={histPage <= 1} onClick={() => setHistPage(p => Math.max(1, p - 1))}>{tr('Previous')}</button>
              <button type="button" className="col-btn col-btn-secondary" disabled={histPage >= historyData.total_pages} onClick={() => setHistPage(p => p + 1)}>{tr('Next')}</button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (view === 'transfer') {
    const transferable = (historyData.items || []).filter(i => i.current_status === 'COLLECTED');
    return (
      <div className="col-page">
        <header className="col-header">
          <div>
            <span className="col-eyebrow">{tr('LABORATORY HANDOVER & CUSTODY')}</span>
            <h1>{tr('Sample Transfer')}</h1>
            <p>{tr('Record laboratory handover. Authorized receiving laboratory staff must acknowledge receipt separately.')}</p>
          </div>
        </header>

        {transferMsg && <div className="col-info-box" role="status"><CheckCircle2 size={18} /><span>{transferMsg}</span></div>}
        {errorMsg && <div className="col-alert-box" role="alert"><AlertTriangle size={18} /><span>{errorMsg}</span></div>}

        <section className="col-card">
          <div className="col-card-head">
            <div>
              <h2>{tr('Confirm Sample Handover')}</h2>
              <p>{tr('Select a collected sample awaiting transfer and designate the receiving laboratory and technician.')}</p>
            </div>
          </div>
          <form onSubmit={handleConfirmTransfer} className="col-form-grid">
            <label className="col-field">
              <span>{tr('Collected Sample')}</span>
              <select value={transferSampleId} onChange={e => setTransferSampleId(e.target.value)} required>
                <option value="">{tr('Select sample…')}</option>
                {(historyData.items || []).map(item => (
                  <option key={item.sample_id} value={item.sample_id}>
                    {item.sample_id} · {item.patient_id} ({item.current_status})
                  </option>
                ))}
              </select>
            </label>
            <label className="col-field">
              <span>{tr('Receiving Laboratory')}</span>
              <select value={transferLabId} onChange={e => setTransferLabId(e.target.value)} required>
                {(references.laboratories || []).map(l => <option key={l.lab_id} value={l.lab_id}>{l.lab_name}</option>)}
              </select>
            </label>
            <label className="col-field">
              <span>{tr('Receiving Laboratory Technician')}</span>
              <select value={transferTechId} onChange={e => setTransferTechId(e.target.value)} required>
                {(references.lab_technicians || []).map(t => <option key={t.user_id} value={t.user_id}>{t.staff_id} · {t.full_name}</option>)}
              </select>
            </label>
            <label className="col-field">
              <span>{tr('Transfer Date & Time')}</span>
              <input type="datetime-local" value={transferredAt} onChange={e => setTransferredAt(e.target.value)} required />
            </label>
            <label className="col-field" style={{ gridColumn: '1 / -1' }}>
              <span>{tr('Handover Notes')}</span>
              <textarea value={handoverNotes} onChange={e => setHandoverNotes(e.target.value)} placeholder={tr('Ice-pack transport box seal ID, tube count, courier notes')} />
            </label>
            <div>
              <button type="submit" className="col-btn" disabled={submitting || !transferable.some(s => s.sample_id === transferSampleId)}>
                <Send size={16} aria-hidden="true" />
                {submitting ? tr('Recording Handover…') : tr('Confirm Handover')}
              </button>
            </div>
          </form>
        </section>

        {transferDetail && (
          <section className="col-card">
            <div className="col-card-head">
              <div>
                <h2>{tr('Auditable Chain of Custody')} · {transferDetail.sample_id}</h2>
                <p>
                  {tr('Transfer status')}: <span className={statusBadgeClass(transferDetail.transfer_status || transferDetail.status)}>{transferDetail.transfer_status || transferDetail.status}</span>
                  {' · '}
                  {tr('Receipt acknowledgement')}: <strong>{transferDetail.receipt_acknowledged ? tr('Acknowledged by authorized Lab Technician') : tr('Pending authorized Lab receipt')}</strong>
                </p>
              </div>
            </div>
            <div className="col-timeline">
              {(transferDetail.custody_events || []).map(ev => (
                <div className="col-timeline-item" key={ev.event_id}>
                  <strong>{ev.event_type} ({ev.from_status || 'START'} → {ev.to_status})</strong>
                  <span>{ev.notes}</span>
                  <div><small>{ev.actor_role} · {ev.created_at}</small></div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (view === 'notifications') {
    return (
      <div className="col-page">
        <header className="col-header">
          <div>
            <span className="col-eyebrow">{tr('CUSTODY ALERTS')}</span>
            <h1>{tr('Notifications')} ({unreadCount} {tr('unread')})</h1>
            <p>{tr('Task assignments, laboratory receipt confirmations, and sample rejection alerts.')}</p>
          </div>
        </header>
        <section className="col-card">
          {notifications.length === 0 ? (
            <p style={{ color: '#4b6358', fontSize: '.85rem' }}>{tr('No notifications recorded.')}</p>
          ) : (
            <div className="col-timeline">
              {notifications.map(n => (
                <div className="col-timeline-item" key={n.notification_id} style={{ opacity: n.is_read ? 0.72 : 1, borderLeftColor: n.severity === 'error' ? '#dc2626' : '#14532d' }}>
                  <strong>{n.title} {!n.is_read && <span className="col-badge green">NEW</span>}</strong>
                  <span>{n.message}</span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                    <small>{n.created_at}</small>
                    {!n.is_read && <button type="button" className="col-btn col-btn-secondary" style={{ minHeight: '30px', padding: '4px 10px' }} onClick={() => handleMarkRead(n.notification_id)}>{tr('Mark read')}</button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="col-page">
      <header className="col-header">
        <div>
          <span className="col-eyebrow">{tr('ROLE & ACCESS PROFILE')}</span>
          <h1>{tr('Collector Profile')}</h1>
          <p>{tr('Authenticated staff details and strict role-based security boundaries.')}</p>
        </div>
      </header>
      <section className="col-card">
        {profile ? (
          <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', margin: 0 }}>
            <div><dt style={{ fontSize: '.74rem', color: '#4b6358' }}>{tr('Full Name')}</dt><dd style={{ fontWeight: 700, margin: '4px 0 0' }}>{profile.full_name}</dd></div>
            <div><dt style={{ fontSize: '.74rem', color: '#4b6358' }}>{tr('Staff ID')}</dt><dd style={{ fontWeight: 700, margin: '4px 0 0' }}>{profile.staff_id}</dd></div>
            <div><dt style={{ fontSize: '.74rem', color: '#4b6358' }}>{tr('Username')}</dt><dd style={{ fontWeight: 700, margin: '4px 0 0' }}>{profile.username}</dd></div>
            <div><dt style={{ fontSize: '.74rem', color: '#4b6358' }}>{tr('Assigned PHC')}</dt><dd style={{ fontWeight: 700, margin: '4px 0 0' }}>{profile.phc_name || profile.phc_id || 'Manyam District'}</dd></div>
            <div><dt style={{ fontSize: '.74rem', color: '#4b6358' }}>{tr('Cluster Zone')}</dt><dd style={{ fontWeight: 700, margin: '4px 0 0' }}>{profile.zone || 'Field Collection'}</dd></div>
          </dl>
        ) : <p>{tr('Loading profile…')}</p>}
      </section>
      <section className="col-card">
        <h2>{tr('Enforced Backend & Frontend Permissions')}</h2>
        <div className="col-form-grid" style={{ marginTop: '12px' }}>
          <div className="col-info-box">
            <div>
              <strong>{tr('Permitted Actions')}</strong>
              <p style={{ margin: '6px 0 0' }}>{tr('View only authorized assigned patients, verify identity & consent status, collect samples, generate MSC-SMP-XXXXXXXX IDs & non-PII QR tags, transfer custody, and view personal collection history.')}</p>
            </div>
          </div>
          <div className="col-alert-box">
            <div>
              <strong>{tr('Restricted & Blocked Actions (HTTP 403)')}</strong>
              <p style={{ margin: '6px 0 0' }}>{tr('Cannot alter AI predictions, view/modify doctor diagnoses, acknowledge/approve lab results, access unassigned patients, change patient consent status, or delete audit custody history.')}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
