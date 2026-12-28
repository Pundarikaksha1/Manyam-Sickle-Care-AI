import React, { createContext, useContext, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarDays, CheckCircle2, ClipboardCheck, FileText, Search, ShieldCheck, Stethoscope, Users } from 'lucide-react';
import { useApp } from './appContext';
import { useAuth } from './auth';
import { fetchJsonWithTimeout, isAbortOrTimeoutError } from './apiBase';
import { useI18n } from './i18n';
import './doctor-workspace.css';

const assignedPatientIds = new Set(['MS-2041', 'MS-2042', 'MS-2043', 'MS-2044', 'MS-2045']);
const DoctorContext = createContext(null);
const initialReports = [
  {
    sampleId: 'LAB-2404', patientId: 'MS-2044', receivedAt: '2026-12-06', status: 'Pending review',
    smearImage: '/reports/demo-smear.svg',
    ai: { kind: 'Fixed demonstration screening', detected: 128, potentiallyAbnormal: 16 },
    lab: { test: 'Complete blood count', values: 'Illustrative haemoglobin 11.8 g/dL', observations: 'Synthetic laboratory observation.' },
  },
  {
    sampleId: 'LAB-2301', patientId: 'MS-2042', receivedAt: '2026-12-04', status: 'Pending review',
    smearImage: '/reports/demo-smear.svg',
    ai: { kind: 'Fixed demonstration screening', detected: 128, potentiallyAbnormal: 16 },
    lab: { test: 'HPLC', values: 'Illustrative HbA 96%, HbA2 3%, HbF 1%', observations: 'Synthetic haemoglobin fractions entered by a sample technician.' },
  },
];
const initialFollowUps = [
  { patientId: 'MS-2041', date: '2026-12-02', ashaId: 'ASHA-001', status: 'Due' },
  { patientId: 'MS-2045', date: '2026-12-07', ashaId: 'ASHA-001', status: 'Due' },
];
const isHaemoglobinTest = report => ['HPLC', 'Haemoglobin electrophoresis'].includes(report?.lab?.test);

export function DoctorProvider({ children }) {
  const [reports, setReports] = useState(initialReports);
  const [assessments, setAssessments] = useState({});
  const [followUps, setFollowUps] = useState(initialFollowUps);
  const [handoffPatientId, setHandoffPatientId] = useState(null);
  const saveAssessment = (patientId, value) => setAssessments(current => ({ ...current, [patientId]: value }));
  const setReportStatus = (sampleId, status) => setReports(current => current.map(report => report.sampleId === sampleId ? { ...report, status } : report));
  const scheduleFollowUp = value => setFollowUps(current => [...current.filter(item => item.patientId !== value.patientId), value]);
  return <DoctorContext.Provider value={{ reports, assessments, followUps, handoffPatientId, setHandoffPatientId, saveAssessment, setReportStatus, scheduleFollowUp }}>{children}</DoctorContext.Provider>;
}

function useDoctor() { return useContext(DoctorContext); }
function useAssignedPatients() {
  const { records } = useApp();
  return records.filter(patient => assignedPatientIds.has(patient.id));
}
function latestReport(reports, patientId) { return reports.find(report => report.patientId === patientId); }
function screeningHistory(patient) {
  const noted = patient.notes?.['Previous screening history'];
  if (noted) return noted;
  if (patient.status === 'Screening complete') return `Screening complete · ${patient.date || 'date not recorded'}`;
  if (patient.status === 'Lab confirmation') return 'Lab confirmation pending';
  return 'Not recorded';
}
function Status({ value }) {
  const { tr } = useI18n();
  const tone = value === 'Verified' || value === 'Scheduled' ? 'done' : value === 'Additional testing requested' ? 'caution' : 'neutral';
  return <span className={`doctor-status ${tone}`}>{tr(value)}</span>;
}
function Header({ eyebrow, title, description }) {
  const { tr } = useI18n();
  return <header className="doctor-heading"><span className="doctor-kicker">{tr(eyebrow)}</span><h1>{tr(title)}</h1><p>{tr(description)}</p></header>;
}
function DemoNote() {
  const { tr } = useI18n();
  return <div className="doctor-demo"><ShieldCheck size={17} aria-hidden="true" />{tr('Doctor workspace demonstration. Use synthetic records only; changes reset on reload or sign-out.')}</div>;
}

function Dashboard() {
  const { tr } = useI18n();
  const { session } = useAuth();
  const patients = useAssignedPatients();
  const { reports, followUps } = useDoctor();
  const [aiAnalyses, setAiAnalyses] = useState([]);
  const [aiLoadError, setAiLoadError] = useState('');
  const [zoom, setZoom] = useState(100);
  const recent = [...reports].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const activeReport = recent[0] || null;
  const activePatient = activeReport ? patients.find(p => p.id === activeReport.patientId) : patients[0];

  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    fetchJsonWithTimeout('/api/v1/analyses', { headers: { Authorization: `Bearer ${session.token}` } }, 12000)
      .then(({ response, data }) => {
        if (!active) return;
        if (!response.ok) {
          setAiLoadError(data?.detail || `Could not load AI screening queue (HTTP ${response.status}).`);
          return;
        }
        setAiLoadError('');
        if (Array.isArray(data?.analyses)) setAiAnalyses(data.analyses);
      })
      .catch(err => {
        if (!active) return;
        setAiLoadError(
          isAbortOrTimeoutError(err)
            ? 'AI screening queue timed out. Check backend status.'
            : 'AI screening queue unavailable (backend disconnected).',
        );
      });
    return () => { active = false; };
  }, [session?.token]);

  const urgentQueue = aiAnalyses
    .filter(a => a.review_status === 'Pending Expert Review' && (a.prediction_category === 'Positive' || a.prediction_category === 'Elongated Present' || (a.elongated_count || 0) >= 1 || /Positive|Borderline/i.test(a.screening_result || '')))
    .sort((a, b) => (b.elongated_count || 0) - (a.elongated_count || 0));

  const pendingReportsCount = reports.filter(report => report.status !== 'Verified').length;
  const verifiedReportsCount = reports.filter(report => report.status === 'Verified').length;
  const uncertainCount = urgentQueue.length;
  const confirmatoryCount = reports.filter(report => !isHaemoglobinTest(report) && report.status !== 'Verified').length;
  const dueFollowUpsCount = followUps.filter(item => item.status === 'Due').length;

  const stats = [
    [pendingReportsCount, 'Pending doctor reviews', 'primary'],
    [aiAnalyses.filter(a => a.review_status === 'Pending Expert Review').length, 'AI results awaiting review', 'primary'],
    [uncertainCount, 'Uncertain / urgent results', 'danger'],
    [confirmatoryCount, 'Confirmatory tests pending', 'primary'],
    [dueFollowUpsCount, 'Follow-ups pending', 'primary'],
    [verifiedReportsCount, 'Completed reviews', 'success'],
  ];
  return <div className="doctor-page">
    <header className="doctor-heading">
      <div>
        <h1>{tr('Doctor dashboard')}</h1>
        <p>{tr('Review assigned sample patients, incoming laboratory reports, and clinical follow-ups.')}</p>
      </div>
    </header>
    <div className="doctor-clinical-notice" role="note">
      <AlertTriangle size={17} aria-hidden="true" />
      <span><strong>{tr('Clinical Decision Notice:')}</strong> {tr('AI output is not a final medical diagnosis. The reviewing doctor must make the clinical assessment and record confirmatory testing, referral, and follow-up steps per clinical guidelines.')}</span>
    </div>
    {aiLoadError && (
      <div className="doctor-clinical-notice" role="alert" style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#991b1b' }}>
        <AlertTriangle size={17} aria-hidden="true" />
        <span>{tr(aiLoadError)}</span>
      </div>
    )}
    {urgentQueue.length > 0 && (
      <section className="doctor-card doctor-urgent-card" aria-label={tr('Action required')}>
        <div className="doctor-section-heading">
          <div>
            <h2 className="doctor-urgent-title">
              <AlertTriangle size={18} aria-hidden="true" />
              {tr('Action Required: Urgent AI Screening Reviews')} ({urgentQueue.length})
            </h2>
            <p>{tr('Flagged blood smears awaiting Medical Officer verification, prioritized by sickle-shaped cell count.')}</p>
          </div>
          <Link className="doctor-link" to="/history">
            {tr('Open Priority Queue')} <ArrowRight size={15} />
          </Link>
        </div>
        <div className="doctor-list">
          {urgentQueue.slice(0, 3).map(item => (
            <Link className="doctor-list-row" key={item.analysis_id} to={`/history?id=${encodeURIComponent(item.analysis_id)}`}>
              <span>
                <strong>{item.image_name} · {item.prediction_category || `${item.elongated_count || 0} ${tr('CNN elongated candidates (provisional)')}`}</strong>
                <small>{tr('Patient ID')}: {item.patient_id || 'N/A'} · {tr('Sample')}: {item.sample_id || 'N/A'} · <code className="st-mono">{item.analysis_id.slice(0, 8)}</code></small>
              </span>
              <span className="doctor-status danger">{tr('Urgent Review')}</span>
            </Link>
          ))}
        </div>
      </section>
    )}
    <section className="doctor-stats" aria-label={tr('Doctor statistics')}>
      {stats.map(([count, label, tone]) => <article className="doctor-stat" key={label}>
        <span className="doctor-stat-label">{tr(label)}</span>
        <strong className={`st-num is-${count > 0 ? tone : 'primary'}`}>{count}</strong>
      </article>)}
    </section>

    <div className="doctor-mobile-cta">
      <Link className="st-btn-primary" to={activeReport ? `/reports?report=${encodeURIComponent(activeReport.sampleId)}` : '/reports'}>
        {tr('Open Next Priority Review')}
      </Link>
    </div>

    <section className="doctor-card doctor-desktop-section">
      <div className="doctor-section-heading">
        <div>
          <h2>{tr('Pending Review Queue')}</h2>
          <p>{tr('Select a case to inspect microscopy imagery, AI classification output, and record clinical assessment.')}</p>
        </div>
        <div className="doctor-head-links">
          <span className="st-badge st-badge-neutral">{recent.length} {tr('priority cases')}</span>
          <Link className="doctor-link" to="/history">{tr('AI History')}</Link>
          <Link className="doctor-link" to="/analytics">{tr('Analytics')}</Link>
          <Link className="doctor-link" to="/reports">{tr('View reports')}</Link>
        </div>
      </div>
      <div className="doctor-table-wrap">
        <table className="doctor-table" aria-label={tr('Pending review queue')}>
          <thead>
            <tr>
              <th>{tr('Patient ID')}</th>
              <th>{tr('Sample ID')}</th>
              <th>{tr('Test / Source')}</th>
              <th>{tr('AI Summary')}</th>
              <th>{tr('Submitted')}</th>
              <th>{tr('Priority')}</th>
              <th>{tr('Action')}</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((report, i) => (
              <tr key={report.sampleId} className="doctor-list-row">
                <td className="st-mono">{report.patientId}</td>
                <td className="st-mono"><strong>{report.sampleId}</strong></td>
                <td>{tr(report.lab.test)}</td>
                <td>{report.ai.potentiallyAbnormal} {tr('flagged (demo)')}</td>
                <td className="st-num">{report.receivedAt}</td>
                <td><span className={`st-badge ${i === 0 ? 'st-badge-danger' : 'st-badge-warning'}`}>{tr(i === 0 ? 'High' : 'Routine')}</span></td>
                <td><Link className="doctor-action-btn" to={`/reports?report=${encodeURIComponent(report.sampleId)}`}>{tr('Review')}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>

    {activeReport && (
      <div className="doctor-preview-grid doctor-desktop-section">
        <section className="doctor-card">
          <div className="doctor-viewer-head">
            <div>
              <h2>{tr('Microscopy Image Viewer')}</h2>
              <p className="st-mono">{activeReport.sampleId} · {activeReport.patientId}</p>
            </div>
            <div className="doctor-zoom-controls">
              <button type="button" aria-label={tr('Zoom out')} onClick={() => setZoom(z => Math.max(60, z - 20))}>−</button>
              <span className="st-num">{zoom}%</span>
              <button type="button" aria-label={tr('Zoom in')} onClick={() => setZoom(z => Math.min(200, z + 20))}>+</button>
              <button type="button" onClick={() => setZoom(100)}>{tr('Reset')}</button>
            </div>
          </div>
          <div className="doctor-preview-frame">
            <img src="/stitch/smear-preview.png" alt={tr('Illustrative blood smear preview')} style={{ transform: `scale(${zoom / 100})` }} />
          </div>
          <div className="doctor-preview-meta">
            <div><small>{tr('Source')}</small><strong>{tr(activeReport.lab.test)}</strong></div>
            <div><small>{tr('Detected')}</small><strong className="st-num">{activeReport.ai.detected} {tr('cells (demo)')}</strong></div>
            <div><small>{tr('Status')}</small><strong>{tr(activeReport.status)}</strong></div>
          </div>
        </section>

        <section className="doctor-card">
          <div className="doctor-section-heading">
            <div>
              <h2>{tr('Clinical Review & Assessment Summary')}</h2>
              <p>{tr('Record clinical observations, confirmatory testing, referral, and follow-up.')}</p>
            </div>
          </div>
          <div className="doctor-summary-box">
            <div>
              <small>{tr('Patient Screening Info')}</small>
              <strong>{activePatient ? `${activePatient.name} (${activePatient.village})` : activeReport.patientId}</strong>
              <span className="st-mono">{activeReport.patientId}</span>
            </div>
            <div>
              <small>{tr('Sample & Lab Test')}</small>
              <strong>{activeReport.sampleId}</strong>
              <span>{tr(activeReport.lab.test)}</span>
            </div>
          </div>
          <p className="doctor-muted">{activeReport.lab.values} — {tr(activeReport.lab.observations)}</p>
          <div className="doctor-actions">
            <Link className="st-btn-primary" to={`/clinical-assessment?patient=${encodeURIComponent(activeReport.patientId)}`}>
              {tr('Open Clinical Assessment')}
            </Link>
            <Link className="st-btn-outline" to={`/reports?report=${encodeURIComponent(activeReport.sampleId)}`}>
              {tr('Inspect Full Report')}
            </Link>
          </div>
        </section>
      </div>
    )}

    <DemoNote />
  </div>;
}

function PatientDetails({ patient, reports }) {
  const { tr } = useI18n();
  if (!patient) return null;
  const notes = patient.notes || {};
  const previous = reports.filter(report => report.patientId === patient.id);
  return <section className="doctor-card doctor-patient-detail" aria-label={tr('Authorized patient record')}><div className="doctor-section-heading"><div><h2>{patient.name}</h2><p>{patient.id} · {patient.village}</p></div><Link className="doctor-link" to={`/clinical-assessment?patient=${encodeURIComponent(patient.id)}`}>{tr('Open clinical assessment')}</Link></div>
    <dl className="doctor-facts"><div><dt>{tr('Patient ID')}</dt><dd>{patient.id}</dd></div><div><dt>{tr('Age')}</dt><dd>{patient.age ?? tr('Not recorded')}</dd></div><div><dt>{tr('Village')}</dt><dd>{patient.village || tr('Not recorded')}</dd></div><div><dt>{tr('Screening status')}</dt><dd>{tr(patient.status || 'Not recorded')}</dd></div></dl>
    <div className="doctor-history"><section><h3>{tr('Medical history')}</h3><p>{notes['Existing health conditions'] || tr('Not recorded')}</p></section><section><h3>{tr('Family history')}</h3><p>{notes['Family medical history'] || tr('Not recorded')}</p></section><section><h3>{tr('Screening history')}</h3><p>{tr(screeningHistory(patient))}</p></section><section><h3>{tr('Previous medical reports')}</h3>{previous.length ? previous.map(report => <Link key={report.sampleId} className="doctor-link" to={`/reports?report=${encodeURIComponent(report.sampleId)}`}>{report.sampleId} · {tr(report.lab.test)} · {tr(report.status)}</Link>) : <p>{notes['Previous laboratory results'] || tr('Not recorded')}</p>}</section></div>
  </section>;
}

function Patients() {
  const { tr } = useI18n();
  const patients = useAssignedPatients();
  const { reports } = useDoctor();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All statuses');
  const filtered = patients.filter(patient => (filter === 'All statuses' || patient.status === filter) && `${patient.id} ${patient.name} ${patient.village}`.toLowerCase().includes(query.toLowerCase()));
  const selected = filtered.find(patient => patient.id === params.get('patient')) || filtered[0];
  return <div className="doctor-page"><Header eyebrow="ASSIGNED CARE" title="Patients" description="Search and review only the synthetic patients assigned to this doctor account." /><DemoNote />
    <div className="doctor-two-col"><section className="doctor-card"><div className="doctor-section-heading"><h2>{tr('Assigned patient records')}</h2><span className="doctor-count">{patients.length}</span></div><label className="doctor-search"><Search size={18} aria-hidden="true" /><input value={query} onChange={event => setQuery(event.target.value)} aria-label={tr('Search patients')} placeholder={tr('Search patients')} /></label><label className="doctor-field">{tr('Screening status filter')}<select value={filter} onChange={event => setFilter(event.target.value)}>{['All statuses', 'Screening complete', 'Lab confirmation', 'Follow-up due', 'Registered'].map(value => <option key={value} value={value}>{tr(value)}</option>)}</select></label><div className="doctor-list">{filtered.map(patient => <button type="button" key={patient.id} className={`doctor-list-row ${selected?.id === patient.id ? 'selected' : ''}`} onClick={() => setParams({ patient: patient.id })}><span><strong>{patient.name}</strong><small>{patient.id} · {patient.village}</small></span><Status value={patient.status} /></button>)}</div>{!filtered.length && <p className="doctor-empty">{tr('No assigned sample patients match your search.')}</p>}</section><PatientDetails patient={selected} reports={reports} /></div>
  </div>;
}

function ReportDetails({ report, onRequestTesting }) {
  const { tr } = useI18n();
  if (!report) return null;
  return <section className="doctor-card doctor-report-detail" aria-label={tr('Laboratory report detail')}><div className="doctor-section-heading"><div><h2>{report.sampleId}</h2><p>{tr('Patient ID')} {report.patientId} · {report.receivedAt}</p></div><Status value={report.status} /></div>
    <figure className="doctor-smear"><img src={report.smearImage} alt={tr('Illustrative blood smear, not a patient specimen')} /><figcaption>{tr('Illustrative image only. The submitted patient smear is unavailable in this demonstration.')}</figcaption></figure>
    <div className="doctor-report-grid"><section><h3>{tr('AI screening findings')}</h3><p className="doctor-muted">{tr('Fixed demonstration values; not derived from this smear image.')}</p><dl><div><dt>{tr('Detected cells')}</dt><dd>{report.ai.detected}</dd></div><div><dt>{tr('Potentially abnormal')}</dt><dd>{report.ai.potentiallyAbnormal}</dd></div></dl><p className="doctor-safety">{tr('AI screening is not a confirmed diagnosis.')}</p></section><section><h3>{tr('Laboratory observations')}</h3><p>{report.lab.observations}</p><h3>{tr('Laboratory test result')}</h3><p><strong>{tr(report.lab.test)}</strong> · {report.lab.values}</p>{!isHaemoglobinTest(report) && <p className="doctor-safety">{tr('CBC alone does not confirm sickle cell status.')}</p>}</section></div>
    <div className="doctor-actions"><Link className="doctor-primary" to={`/clinical-assessment?patient=${encodeURIComponent(report.patientId)}`}>{tr('Review in clinical assessment')}</Link>{report.status === 'Pending review' && <button type="button" className="doctor-secondary" onClick={() => onRequestTesting(report.sampleId)}>{tr('Request additional testing')}</button>}</div>
  </section>;
}

function Reports() {
  const { tr } = useI18n();
  const { reports, setReportStatus } = useDoctor();
  const [params, setParams] = useSearchParams();
  const [message, setMessage] = useState('');
  const selected = reports.find(report => report.sampleId === params.get('report')) || reports[0];
  function requestTesting(sampleId) { setReportStatus(sampleId, 'Additional testing requested'); setMessage('Additional testing marked in this demonstration. No laboratory was contacted.'); }
  return <div className="doctor-page"><Header eyebrow="LABORATORY HANDOFF" title="Reports" description="Review illustrative technician submissions before recording a clinical assessment." /><DemoNote /><p className="doctor-safety">{tr('Report review and additional-testing requests are local demonstrations. No laboratory or clinician is contacted.')}</p><p className="doctor-message" role="status">{tr(message)}</p>
    <div className="doctor-two-col"><section className="doctor-card"><div className="doctor-section-heading"><h2>{tr('Received reports')}</h2><span className="doctor-count">{reports.length}</span></div><div className="doctor-list">{reports.map(report => <button type="button" key={report.sampleId} className={`doctor-list-row ${selected?.sampleId === report.sampleId ? 'selected' : ''}`} onClick={() => setParams({ report: report.sampleId })}><span><strong>{report.sampleId}</strong><small>{tr('Patient ID')} {report.patientId} · {tr(report.lab.test)}</small></span><Status value={report.status} /></button>)}</div></section><ReportDetails report={selected} onRequestTesting={requestTesting} /></div>
  </div>;
}

function ClinicalAssessment() {
  const { tr } = useI18n();
  const patients = useAssignedPatients();
  const { reports, assessments, saveAssessment, setReportStatus } = useDoctor();
  const [params, setParams] = useSearchParams();
  const selectedId = patients.some(patient => patient.id === params.get('patient')) ? params.get('patient') : patients[0]?.id;
  const patient = patients.find(item => item.id === selectedId);
  const report = latestReport(reports, selectedId);
  const saved = assessments[selectedId] || {};
  const [form, setForm] = useState(saved);
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState('');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  React.useEffect(() => { setForm(assessments[selectedId] || {}); setReviewed(false); setMessage(''); }, [selectedId]);
  const update = (field, value) => setForm(current => ({ ...current, [field]: value }));
  const canSave = Boolean(form.observations?.trim() || form.diagnosis?.trim() || form.recommendations?.trim() || form.referralDetails?.trim() || form.followUpDate);
  const canVerify = Boolean(report && report.status === 'Pending review' && isHaemoglobinTest(report) && reviewed && form.observations?.trim() && (!form.followUpDate || form.followUpDate >= today));
  function save(verify) {
    if (!patient || !canSave || (verify && !canVerify)) return;
    if (form.followUpDate && form.followUpDate < today) { setMessage('Choose a follow-up date that is not in the past.'); return; }
    saveAssessment(patient.id, { ...form, verified: Boolean(verify), reportId: report?.sampleId || null });
    if (verify) setReportStatus(report.sampleId, 'Verified');
    setMessage(verify ? 'Demo report verified by the doctor in this browser session. No diagnosis was generated.' : 'Clinical assessment draft saved in this browser session.');
  }
  if (!patient) return <div className="doctor-page"><DemoNote /><p>{tr('No assigned sample patient is available.')}</p></div>;
  return <div className="doctor-page"><Header eyebrow="CLINICAL REVIEW" title="Clinical assessment" description="Document your own assessment using patient history and supplied laboratory evidence." /><DemoNote /><div className="doctor-two-col"><section className="doctor-card"><h2>{tr('Patient and laboratory context')}</h2><dl className="doctor-facts"><div><dt>{tr('Patient ID')}</dt><dd>{patient.id}</dd></div><div><dt>{tr('Patient name')}</dt><dd>{patient.name}</dd></div><div><dt>{tr('Age')}</dt><dd>{patient.age ?? tr('Not recorded')}</dd></div><div><dt>{tr('Village')}</dt><dd>{patient.village}</dd></div></dl><label className="doctor-field">{tr('Select patient')}<select value={patient.id} onChange={event => setParams({ patient: event.target.value })}>{patients.map(item => <option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}</select></label><div className="doctor-context"><h3>{tr('Laboratory findings')}</h3>{report ? <><p><strong>{report.sampleId} · {tr(report.lab.test)}</strong></p><p>{report.lab.values}</p><p>{tr('AI screening: fixed demonstration only; not a diagnosis.')}</p><Status value={report.status} /></> : <p>{tr('No submitted sample laboratory report is available for this patient.')}</p>}</div></section><section className="doctor-card"><h2>{tr('Doctor-entered assessment')}</h2><p className="doctor-muted">{tr('No diagnosis or medication is generated from AI findings. Enter only your own reviewed clinical decisions.')}</p><fieldset className="doctor-form" disabled={report?.status === 'Verified'}><label>{tr('Clinical observations')}<textarea rows={3} value={form.observations || ''} onChange={event => update('observations', event.target.value)} maxLength={500} /></label><label>{tr('Confirmed clinical diagnosis (optional)')}<textarea rows={2} value={form.diagnosis || ''} onChange={event => update('diagnosis', event.target.value)} maxLength={300} disabled={!isHaemoglobinTest(report)} placeholder={tr(isHaemoglobinTest(report) ? 'Enter only if supported by your clinical review.' : 'A haemoglobin test is required before entering a confirmed diagnosis.')} /></label><label>{tr('Medical recommendations')}<textarea rows={3} value={form.recommendations || ''} onChange={event => update('recommendations', event.target.value)} maxLength={500} placeholder={tr('Clinician-entered recommendations only')} /></label><label>{tr('Referral details, if required')}<textarea rows={2} value={form.referralDetails || ''} onChange={event => update('referralDetails', event.target.value)} maxLength={300} /></label><label>{tr('Follow-up date')}<input type="date" min={today} value={form.followUpDate || ''} onChange={event => update('followUpDate', event.target.value)} /></label><label className="doctor-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} />{tr('I reviewed the source laboratory result and patient context myself.')}</label><div className="doctor-actions"><button type="button" className="doctor-secondary" disabled={!canSave} onClick={() => save(false)}>{tr('Save assessment')}</button><button type="button" className="doctor-primary" disabled={!canVerify} onClick={() => save(true)}>{tr('Save and Verify Report')}</button></div><p className="doctor-message" role="status">{tr(message)}</p>{!isHaemoglobinTest(report) && <p className="doctor-safety">{tr('Verification in this demo requires a submitted haemoglobin test such as HPLC or electrophoresis; CBC and AI preview alone are insufficient.')}</p>}</fieldset></section></div></div>;
}

function FollowUps() {
  const { tr } = useI18n();
  const patients = useAssignedPatients();
  const { reports, assessments, followUps, handoffPatientId, setHandoffPatientId, scheduleFollowUp } = useDoctor();
  const [patientId, setPatientId] = useState(patients[0]?.id || '');
  const [date, setDate] = useState('');
  const [message, setMessage] = useState('');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  function schedule(event) {
    event.preventDefault();
    if (!patients.some(patient => patient.id === patientId) || !date || date < today) { setMessage('Choose an assigned patient and a future follow-up date.'); return; }
    scheduleFollowUp({ patientId, date, ashaId: 'ASHA-001', status: 'Scheduled' });
    setMessage('Sample follow-up scheduled in this browser session. No ASHA worker was contacted.');
  }
  function canPrepare(item) { return Boolean(assessments[item.patientId]?.recommendations?.trim() && reports.some(report => report.patientId === item.patientId && report.status === 'Verified')); }
  const selectedHandoff = followUps.find(item => item.patientId === handoffPatientId);
  return <div className="doctor-page"><Header eyebrow="CONTINUITY OF CARE" title="Follow-ups" description="Plan sample visits and prepare verified guidance for the assigned ASHA worker." /><DemoNote /><div className="doctor-two-col"><section className="doctor-card"><h2>{tr('Schedule follow-up')}</h2><p className="doctor-muted">{tr('Scheduling and handoffs are local demonstrations; no worker is contacted.')}</p><form className="doctor-form" onSubmit={schedule}><label>{tr('Patient ID')}<select value={patientId} onChange={event => setPatientId(event.target.value)}>{patients.map(patient => <option key={patient.id} value={patient.id}>{patient.id}</option>)}</select></label><label>{tr('Follow-up date')}<input type="date" min={today} value={date} onChange={event => setDate(event.target.value)} required /></label><div className="doctor-assignee"><span>{tr('Assigned ASHA worker')}</span><strong>ASHA-001</strong></div><button type="submit" className="doctor-primary">{tr('Schedule follow-up')}</button><p className="doctor-message" role="status">{tr(message)}</p></form></section><section className="doctor-card"><h2>{tr('Follow-up list')}</h2><div className="doctor-follow-list">{followUps.map(item => <article key={item.patientId}><div><strong>{item.patientId}</strong><small>{item.date} · {item.ashaId}</small></div><Status value={item.status} />{canPrepare(item) && <button type="button" className="doctor-link" onClick={() => setHandoffPatientId(item.patientId)}>{tr('Prepare ASHA handoff')}</button>}</article>)}</div>{selectedHandoff && canPrepare(selectedHandoff) && <div className="doctor-handoff"><h3>{tr('Prepared ASHA handoff')}</h3><p>{tr('Patient ID')}: {selectedHandoff.patientId}</p><p>{tr('Follow-up date')}: {selectedHandoff.date}</p><p>{tr('Verified doctor recommendations')}: {assessments[selectedHandoff.patientId].recommendations}</p><small>{tr('Prepared locally only. Share through an approved channel; no message was sent.')}</small></div>}</section></div></div>;
}

export default function DoctorWorkspace({ view = 'dashboard' }) {
  if (view === 'patients') return <Patients />;
  if (view === 'reports') return <Reports />;
  if (view === 'assessment') return <ClinicalAssessment />;
  if (view === 'followups') return <FollowUps />;
  return <Dashboard />;
}
