import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, FileText, FlaskConical, Microscope, Plus, ShieldCheck, UploadCloud } from 'lucide-react';
import { useApp } from './appContext';
import { useI18n } from './i18n';
import './lab-workspace.css';

const LabContext = createContext(null);
const exampleAnalysis = { quality: 'Reference preview', demo: true };
const initialSamples = [
  { sampleId: 'LAB-2401', patientId: 'MS-2043', collectionDate: '2026-12-05', status: 'Received', source: 'ASHA worker', analysis: null, result: null, submitted: false },
  { sampleId: 'LAB-2402', patientId: 'MS-2041', collectionDate: '2026-12-02', status: 'Received', source: 'ASHA worker', analysis: null, result: null, submitted: false },
  { sampleId: 'LAB-2403', patientId: 'MS-2042', collectionDate: '2026-12-04', status: 'Received', source: 'Lab sample', analysis: exampleAnalysis, result: { test: 'HPLC', testDate: '2026-12-04', values: 'Illustrative HbA 96%, HbA2 3%, HbF 1%', observations: 'Synthetic reference values for clinician review.' }, submitted: false },
  { sampleId: 'LAB-2404', patientId: 'MS-2044', collectionDate: '2026-12-06', status: 'Received', source: 'Lab sample', analysis: exampleAnalysis, result: { test: 'Complete blood count', testDate: '2026-12-06', values: 'Illustrative haemoglobin 11.8 g/dL', observations: 'Synthetic laboratory observation.' }, submitted: true },
];

export function LabProvider({ children }) {
  const [samples, setSamples] = useState(initialSamples);
  const register = value => setSamples(current => [{ ...value, analysis: null, result: null, submitted: false }, ...current]);
  const update = (sampleId, patch) => setSamples(current => current.map(sample => sample.sampleId === sampleId ? { ...sample, ...patch } : sample));
  return <LabContext.Provider value={{ samples, register, update }}>{children}</LabContext.Provider>;
}

function useLab() { return useContext(LabContext); }
function processingStatus(sample) {
  if (sample.submitted) return 'Submitted to doctor (demo)';
  if (sample.result) return 'Report ready';
  if (sample.analysis) return 'Screening preview complete';
  if (sample.status === 'Awaiting collection') return 'Awaiting collection';
  return 'Pending analysis';
}
function reportStatus(sample) {
  if (sample.submitted) return 'Submitted (demo)';
  if (sample.result) return 'Ready to submit';
  return 'Pending laboratory result';
}
function Status({ children, tone = 'neutral' }) { return <span className={`lab-status ${tone}`}>{children}</span>; }
function PageHeader({ eyebrow, title, description, children }) {
  const { tr } = useI18n();
  return <header className="lab-heading"><div><span className="lab-eyebrow">{tr(eyebrow)}</span><h1>{tr(title)}</h1><p>{tr(description)}</p></div>{children}</header>;
}
function DemoNote() {
  const { tr } = useI18n();
  return <div className="lab-demo-note"><ShieldCheck size={17} aria-hidden="true" />{tr('Demonstration data only. Use synthetic IDs and images. Changes reset on reload or sign-out.')}</div>;
}
function SampleTable({ samples, action = false, onReceive }) {
  const { tr } = useI18n();
  return <div className="lab-table-wrap"><table className="lab-table"><thead><tr><th>{tr('Sample ID')}</th><th>{tr('Patient ID')}</th><th>{tr('Collection date')}</th><th>{tr('Processing status')}</th>{action && <th><span className="sr-only">{tr('Action')}</span></th>}</tr></thead><tbody>{samples.map(sample => <tr key={sample.sampleId}><td data-label={tr('Sample ID')}><strong>{sample.sampleId}</strong></td><td data-label={tr('Patient ID')}>{sample.patientId}</td><td data-label={tr('Collection date')}>{sample.collectionDate}</td><td data-label={tr('Processing status')}><Status tone={sample.submitted ? 'done' : sample.result ? 'ready' : 'neutral'}>{tr(processingStatus(sample))}</Status></td>{action && <td data-label={tr('Action')}>{sample.status === 'Awaiting collection' ? onReceive ? <button type="button" className="lab-row-link" onClick={() => onReceive(sample.sampleId)}>{tr('Mark received')}</button> : null : <Link className="lab-row-link" to={`/analysis?sample=${encodeURIComponent(sample.sampleId)}`}>{tr('Open sample')}<ArrowRight size={16} aria-hidden="true" /></Link>}</td>}</tr>)}</tbody></table></div>;
}

function Dashboard() {
  const { tr } = useI18n();
  const { samples } = useLab();
  const recent = [...samples].sort((a, b) => b.collectionDate.localeCompare(a.collectionDate)).slice(0, 5);
  const stats = [
    [FlaskConical, samples.filter(sample => sample.status === 'Received').length, 'Samples received'],
    [Microscope, samples.filter(sample => sample.status === 'Received' && !sample.analysis).length, 'Pending analysis'],
    [CheckCircle2, samples.filter(sample => sample.analysis).length, 'Completed screenings'],
    [FileText, samples.filter(sample => sample.result && !sample.submitted).length, 'Pending reports'],
  ];
  return <div className="lab-page"><PageHeader eyebrow="LAB TECHNICIAN WORKSPACE" title="Laboratory dashboard" description="Track sample intake, screening previews and reports in one place." /><DemoNote /><section className="lab-stats" aria-label={tr('Laboratory statistics')}>{stats.map(([Icon, value, label]) => <article className="lab-stat" key={label}><span className="lab-stat-icon"><Icon size={21} aria-hidden="true" /></span><strong>{value}</strong><span>{tr(label)}</span></article>)}</section><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('Recent samples')}</h2><p>{tr('Processing status for the latest sample records.')}</p></div><Link className="lab-inline-link" to="/samples">{tr('View blood samples')}<ArrowRight size={16} aria-hidden="true" /></Link></div><SampleTable samples={recent} action /></section></div>;
}

function BloodSamples() {
  const { tr } = useI18n();
  const { records } = useApp();
  const { samples, register, update } = useLab();
  const [patientId, setPatientId] = useState(records[0]?.id || '');
  const [sampleId, setSampleId] = useState(`LAB-${2401 + samples.length}`);
  const [collectionDate, setCollectionDate] = useState(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  const [status, setStatus] = useState('Received');
  const [message, setMessage] = useState('');
  const referrals = samples.filter(sample => sample.source === 'ASHA worker');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  function submit(event) {
    event.preventDefault();
    const id = sampleId.trim().toUpperCase();
    if (!records.some(patient => patient.id === patientId)) { setMessage('Choose a sample patient ID.'); return; }
    if (!/^[A-Z0-9-]{4,24}$/.test(id) || samples.some(sample => sample.sampleId === id)) { setMessage('Enter a unique sample ID using 4–24 letters, numbers or hyphens.'); return; }
    if (!collectionDate || collectionDate > today) { setMessage('Choose a collection date that is not in the future.'); return; }
    register({ patientId, sampleId: id, collectionDate, status, source: 'Lab registration' });
    setSampleId(`LAB-${2402 + samples.length}`);
    setMessage('Sample registered for this demonstration session.');
  }
  return <div className="lab-page"><PageHeader eyebrow="SAMPLE INTAKE" title="Blood samples" description="Review illustrative ASHA referrals and register a sample for processing." /><DemoNote /><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('ASHA referrals received')}</h2><p>{tr('Illustrative referrals only; no live ASHA handoff is connected.')}</p></div><Status tone="ready">{referrals.length} {tr('sample referrals')}</Status></div><SampleTable samples={referrals} action />{!referrals.length && <p className="lab-empty">{tr('No sample referrals received.')}</p>}</section><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('Register blood sample')}</h2><p>{tr('Use a synthetic patient ID. Do not enter real identifying information.')}</p></div></div><form onSubmit={submit} className="lab-form"><label>{tr('Patient ID')}<select value={patientId} onChange={event => setPatientId(event.target.value)} required>{records.map(patient => <option key={patient.id} value={patient.id}>{patient.id}</option>)}</select></label><label>{tr('Sample ID')}<input value={sampleId} onChange={event => setSampleId(event.target.value)} maxLength={24} required /></label><label>{tr('Collection date')}<input type="date" value={collectionDate} max={today} onChange={event => setCollectionDate(event.target.value)} required /></label><label>{tr('Sample status')}<select value={status} onChange={event => setStatus(event.target.value)}><option value="Received">{tr('Received')}</option><option value="Awaiting collection">{tr('Awaiting collection')}</option></select></label><div className="lab-form-actions"><button className="lab-primary" type="submit"><Plus size={17} aria-hidden="true" />{tr('Register sample')}</button><span role="status">{tr(message)}</span></div></form></section><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('All blood samples')}</h2><p>{tr('Sample status and processing progress are tracked separately.')}</p></div></div><SampleTable samples={samples} action onReceive={id => { update(id, { status: 'Received' }); setMessage('Sample marked received for this demonstration session.'); }} /></section></div>;
}

function Analysis() {
  const { tr } = useI18n();
  const { samples, update } = useLab();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('sample') || samples[0]?.sampleId;
  const sample = samples.find(item => item.sampleId === selectedId) || samples[0];
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  const reader = useRef(null);
  const imageJob = useRef(0);
  useEffect(() => { imageJob.current += 1; setPreview(null); setMessage(''); reader.current?.abort(); }, [selectedId]);
  useEffect(() => () => { imageJob.current += 1; reader.current?.abort(); }, []);
  function chooseImage(file) {
    const job = ++imageJob.current;
    setMessage(''); setPreview(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) { setMessage('Choose a PNG, JPG or WebP sample image smaller than 10 MB.'); return; }
    reader.current?.abort();
    const nextReader = new FileReader(); reader.current = nextReader;
    nextReader.onload = () => {
      const image = new Image();
      image.onload = () => { if (job === imageJob.current) setPreview({ src: nextReader.result, width: image.naturalWidth, height: image.naturalHeight }); };
      image.onerror = () => { if (job === imageJob.current) setMessage('The sample image could not be opened.'); };
      image.src = nextReader.result;
    };
    nextReader.onerror = () => { if (job === imageJob.current) setMessage('The sample image could not be opened.'); };
    nextReader.readAsDataURL(file);
  }
  const quality = !preview ? 'Upload an image to check technical quality.' : preview.width >= 640 && preview.height >= 480 ? 'Meets preview resolution guide' : 'Below preview resolution guide';
  const canRun = sample?.status === 'Received' && preview && quality === 'Meets preview resolution guide' && !sample.submitted;
  function run() {
    if (!canRun) return;
    update(sample.sampleId, { analysis: { quality, demo: true } });
    setMessage('Fixed demonstration screening shown. The uploaded image was not analyzed.');
  }
  return <div className="lab-page"><PageHeader eyebrow="IMAGE REVIEW" title="AI analysis" description="Preview a sample smear and run the existing fixed screening demonstration." /><DemoNote /><div className="lab-warning">{tr('Simulation only. No diagnostic image model is connected; screening findings are fixed examples and require clinician review.')}</div><div className="lab-two-col"><section className="lab-card"><h2>{tr('Select sample')}</h2><label className="lab-field">{tr('Sample ID')}<select value={sample?.sampleId || ''} onChange={event => setParams({ sample: event.target.value })}>{samples.map(item => <option key={item.sampleId} value={item.sampleId}>{item.sampleId} · {item.patientId}</option>)}</select></label><label className="lab-upload"><UploadCloud size={26} aria-hidden="true" /><strong>{tr('Upload blood smear image')}</strong><span>{tr('PNG, JPG or WebP · up to 10 MB · kept in memory only')}</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label={tr('Upload blood smear image')} onChange={event => { chooseImage(event.target.files?.[0]); event.target.value = ''; }} /></label><div className="lab-preview" aria-label={tr('Microscopic image preview')}>{preview ? <img src={preview.src} alt={tr('Uploaded sample smear preview')} /> : <div><Microscope size={34} aria-hidden="true" /><span>{tr('Microscopic image preview')}</span></div>}</div><div className="lab-quality"><h3>{tr('Image quality assessment')}</h3><p>{tr(quality)}{preview && <span> · {preview.width} × {preview.height} px</span>}</p><small>{tr('Technical resolution check only; blur, staining and clinical quality are not assessed.')}</small></div><button type="button" className="lab-primary" onClick={run} disabled={!canRun}><Microscope size={17} aria-hidden="true" />{tr('Run AI Screening')}</button><p className="lab-inline-message" role="status">{tr(message)}</p></section><section className="lab-card"><h2>{tr('AI screening findings')}</h2>{sample?.analysis ? <><Status tone="ready">{tr('Fixed demonstration output')}</Status><p className="lab-muted">{tr('Illustrative values from the existing screening preview. They are not derived from the uploaded image.')}</p><div className="lab-findings"><div><span>{tr('Detected cells')}</span><strong>128</strong></div><div><span>{tr('Normal-appearing')}</span><strong>112</strong></div><div><span>{tr('Potentially abnormal')}</span><strong>16</strong></div></div><div className="lab-warning">{tr('This is not a confirmed medical diagnosis. A qualified clinician must review any real findings and laboratory tests.')}</div></> : <p className="lab-empty">{tr('No demonstration screening recorded for this sample.')}</p>}</section></div></div>;
}

function LabResults() {
  const { tr } = useI18n();
  const { samples, update } = useLab();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('sample') || samples[0]?.sampleId;
  const sample = samples.find(item => item.sampleId === selectedId) || samples[0];
  const [test, setTest] = useState(sample?.result?.test || 'HPLC');
  const [testDate, setTestDate] = useState(sample?.result?.testDate || '');
  const [values, setValues] = useState(sample?.result?.values || '');
  const [observations, setObservations] = useState(sample?.result?.observations || '');
  const [message, setMessage] = useState('');
  const locked = sample?.submitted || sample?.status !== 'Received';
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  useEffect(() => { setTest(sample?.result?.test || 'HPLC'); setTestDate(sample?.result?.testDate || ''); setValues(sample?.result?.values || ''); setObservations(sample?.result?.observations || ''); setMessage(''); }, [selectedId]);
  function submit(event) {
    event.preventDefault();
    if (!sample || locked || !testDate || testDate > today || !values.trim()) { setMessage('Check the sample status, test date and reported values before saving.'); return; }
    update(sample.sampleId, { result: { test, testDate, values: values.trim(), observations: observations.trim() } });
    setMessage('Demonstration laboratory result saved in this session. It is separate from AI screening.');
  }
  return <div className="lab-page"><PageHeader eyebrow="LABORATORY RECORD" title="Lab results" description="Record technician observations and supplied haemoglobin test results." /><DemoNote /><div className="lab-two-col"><section className="lab-card"><h2>{tr('Laboratory result')}</h2><p className="lab-muted">{tr('Enter values from a supplied test record. This app does not verify or diagnose from these entries.')}</p><p className="lab-muted">{tr('CBC alone does not confirm sickle cell status. A qualified clinician interprets haemoglobin testing.')}</p><label className="lab-field">{tr('Sample ID')}<select value={sample?.sampleId || ''} onChange={event => setParams({ sample: event.target.value })}>{samples.map(item => <option key={item.sampleId} value={item.sampleId}>{item.sampleId} · {item.patientId}</option>)}</select></label><form className="lab-form single" onSubmit={submit}><label>{tr('Laboratory test')}<select value={test} onChange={event => setTest(event.target.value)} disabled={locked}><option value="HPLC">HPLC</option><option value="Haemoglobin electrophoresis">{tr('Haemoglobin electrophoresis')}</option><option value="Complete blood count">{tr('Complete blood count (supporting test)')}</option></select></label><label>{tr('Test date')}<input type="date" value={testDate} max={today} onChange={event => setTestDate(event.target.value)} disabled={locked} required /></label><label>{tr('Reported result or values')}<textarea value={values} onChange={event => setValues(event.target.value)} maxLength={300} rows={3} disabled={locked} required placeholder={tr('Enter values from the sample test record')} /></label><label>{tr('Laboratory observations')}<textarea value={observations} onChange={event => setObservations(event.target.value)} maxLength={300} rows={3} disabled={locked} placeholder={tr('Optional technical observations')} /></label><div className="lab-form-actions"><button className="lab-primary" type="submit" disabled={locked}>{tr('Save laboratory result')}</button><span role="status">{tr(message)}</span></div></form>{sample?.submitted && <p className="lab-muted">{tr('This demonstration report was submitted and is locked in this session.')}</p>}{sample?.status === 'Awaiting collection' && <p className="lab-muted">{tr('Mark the sample received before recording laboratory results.')}</p>}</section><section className="lab-card"><h2>{tr('AI screening preview')}</h2><p className="lab-muted">{tr('AI screening is separate from the technician-entered laboratory result.')}</p>{sample?.analysis ? <><Status tone="ready">{tr('Fixed demonstration output')}</Status><p className="lab-muted">{tr('Illustrative values only; the sample image was not analyzed.')}</p><div className="lab-findings"><div><span>{tr('Detected cells')}</span><strong>128</strong></div><div><span>{tr('Potentially abnormal')}</span><strong>16</strong></div></div></> : <p className="lab-empty">{tr('No demonstration screening recorded for this sample.')}</p>}</section></div></div>;
}

function Reports() {
  const { tr } = useI18n();
  const { samples, update } = useLab();
  const [message, setMessage] = useState('');
  function submit(sample) {
    if (!sample.result || sample.submitted) return;
    update(sample.sampleId, { submitted: true });
    setMessage('Demo report marked submitted. No doctor was contacted.');
  }
  return <div className="lab-page"><PageHeader eyebrow="REPORT HANDOFF" title="Reports" description="Review completion status and mark a sample report ready for doctor review." /><DemoNote /><div className="lab-warning">{tr('Submit Report to Doctor is a local demonstration action. No report is transmitted or clinically signed.')}</div><p className="lab-inline-message" role="status">{tr(message)}</p><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('Laboratory reports')}</h2><p>{tr('Technician-entered laboratory results stay distinct from AI screening previews.')}</p></div></div><div className="lab-report-list">{samples.map(sample => <article className="lab-report" key={sample.sampleId}><div><span className="lab-report-id">{sample.sampleId} · {sample.patientId}</span><Status tone={sample.submitted ? 'done' : sample.result ? 'ready' : 'neutral'}>{tr(reportStatus(sample))}</Status><p>{sample.result ? `${tr(sample.result.test)} · ${sample.result.testDate}` : tr('Awaiting technician-entered laboratory result.')}</p>{sample.result && <p className="lab-result-summary"><strong>{tr('Reported values:')}</strong> {sample.result.values}</p>}</div><div className="lab-report-actions">{sample.result && !sample.submitted && <button type="button" className="lab-primary" onClick={() => submit(sample)}>{tr('Submit Report to Doctor')}</button>}{!sample.result && <Link className="lab-inline-link" to={`/lab-results?sample=${encodeURIComponent(sample.sampleId)}`}>{tr('Record lab result')}<ArrowRight size={16} aria-hidden="true" /></Link>}</div></article>)}</div></section></div>;
}

export default function LabWorkspace({ view = 'dashboard' }) {
  if (view === 'samples') return <BloodSamples />;
  if (view === 'analysis') return <Analysis />;
  if (view === 'results') return <LabResults />;
  if (view === 'reports') return <Reports />;
  return <Dashboard />;
}
