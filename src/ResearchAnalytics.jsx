import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Download, FileText, Search, ShieldCheck } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from './auth';
import { apiUrl, fetchJsonWithTimeout, isAbortOrTimeoutError } from './apiBase';
import { useI18n } from './i18n';
import './lab-workspace.css';

const PIE_COLORS = ['#0e9f90', '#d97706', '#6366f1', '#94a3b8'];

export default function ResearchAnalytics() {
  const { tr } = useI18n();
  const { session } = useAuth();
  const token = session?.token || '';

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [modelVersion, setModelVersion] = useState('All');
  const [morphologyClass, setMorphologyClass] = useState('All');
  const [imageQuality, setImageQuality] = useState('All');
  const [reviewStatus, setReviewStatus] = useState('All');
  const [patientOrSample, setPatientOrSample] = useState('');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function buildQuery() {
    const qs = new URLSearchParams();
    if (dateFrom) qs.set('date_from', dateFrom);
    if (dateTo) qs.set('date_to', dateTo);
    if (modelVersion !== 'All') qs.set('model_version', modelVersion);
    if (morphologyClass !== 'All') qs.set('morphology_class', morphologyClass);
    if (imageQuality !== 'All') qs.set('image_quality', imageQuality);
    if (reviewStatus !== 'All') qs.set('review_status', reviewStatus);
    if (patientOrSample.trim()) qs.set('patient_or_sample', patientOrSample.trim());
    return qs;
  }

  async function loadAnalytics() {
    if (!token) {
      setError('Sign in with an authorized account to load live research analytics.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const qs = buildQuery();
      const { response: resp, data: json } = await fetchJsonWithTimeout(`/api/v1/analytics/research?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      }, 20000);
      if (!resp.ok) throw new Error(json.detail || 'Could not load research analytics.');
      setData(json);
    } catch (err) {
      if (isAbortOrTimeoutError(err)) {
        setError('Analytics request timed out. Please retry.');
      } else {
        setError(err instanceof TypeError ? 'Backend unreachable. Start the local FastAPI server and retry.' : err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAnalytics();
  }, [token, dateFrom, dateTo, modelVersion, morphologyClass, imageQuality, reviewStatus]);

  function exportUrl(kind) {
    const qs = buildQuery();
    if (token) qs.set('token', token);
    return apiUrl(`/api/v1/analytics/export/${kind}?${qs.toString()}`);
  }

  const ov = data?.overview || {};
  const ds = data?.dataset_analytics || {};
  const ma = data?.morphology_analytics || {};
  const mp = data?.model_performance || {};
  const hr = data?.human_review_analytics || {};
  const dr = data?.actual_date_range || {};
  const rangeLabel = `${dr.from || 'N/A'} – ${dr.to || 'N/A'} · n=${ov.total_analyses ?? 0} analyses`;

  return (
    <div className="lab-page">
      <header className="lab-heading">
        <div>
          <span className="lab-eyebrow">{tr('RESEARCH ANALYTICS')}</span>
          <h1>{tr('Research analytics dashboard')}</h1>
          <p>{tr('Live metrics computed strictly from database records, model evaluations, and separate human reviews.')}</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {token && (
            <>
              <a className="lab-row-link" href={exportUrl('csv')} download="manyam_research_analytics.csv"><Download size={15} />{tr('Export CSV')}</a>
              <a className="lab-primary" href={exportUrl('pdf')} target="_blank" rel="noreferrer"><FileText size={15} />{tr('Export PDF Summary')}</a>
            </>
          )}
          <Link className="lab-row-link" to="/history">{tr('Analysis History')}</Link>
        </div>
      </header>

      <div className="lab-demo-note">
        <ShieldCheck size={17} aria-hidden="true" />
        {tr('Cell-level morphology counts are not patient-level sickle cell disease prevalence. Original AI predictions remain separate from human corrections.')}
      </div>

      {ov.total_pending_reviews > 0 && (
        <section className="lab-card" aria-label={tr('Medical Officer Attention Alert')} style={{ borderLeft: '4px solid #dc2626', background: '#fef2f2', marginBottom: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <strong style={{ color: '#991b1b' }}>{tr('Medical Officer Attention')}: {ov.total_pending_reviews} {tr('analyses pending expert review')}</strong>
              <p className="lab-muted" style={{ margin: '4px 0 0', color: '#7f1d1d' }}>
                {tr('Flagged smears are prioritized at the top of the Analysis History & Review queue.')}
              </p>
            </div>
            <Link className="lab-primary" to="/history">{tr('Review Priority Queue')}</Link>
          </div>
        </section>
      )}

      {/* Filters */}
      <section className="lab-card" aria-label={tr('Analytics filters')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '8px' }}>
          <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} aria-label={tr('Date from')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
          <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} aria-label={tr('Date to')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
          <select value={modelVersion} onChange={e => setModelVersion(e.target.value)} aria-label={tr('Filter model version')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <option value="All">{tr('All model versions')}</option>
            <option value="v1.0.0 (LocalizerV2 + MobileNetV3)">v1.0.0 (LocalizerV2 + MobileNetV3)</option>
          </select>
          <select value={morphologyClass} onChange={e => setMorphologyClass(e.target.value)} aria-label={tr('Filter morphology class')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <option value="All">{tr('All morphology classes')}</option>
            <option value="Circular">Circular</option>
            <option value="Elongated">Elongated</option>
            <option value="Other">Other</option>
          </select>
          <select value={imageQuality} onChange={e => setImageQuality(e.target.value)} aria-label={tr('Filter image quality')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <option value="All">{tr('All quality statuses')}</option>
            <option value="Quality Passed">{tr('Quality Passed')}</option>
            <option value="Quality Review">{tr('Quality Review')}</option>
            <option value="No Detections">{tr('No Detections')}</option>
          </select>
          <select value={reviewStatus} onChange={e => setReviewStatus(e.target.value)} aria-label={tr('Filter review status')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <option value="All">{tr('All review statuses')}</option>
            <option value="Pending Expert Review">{tr('Pending Expert Review')}</option>
            <option value="Reviewed - Confirmed">{tr('Reviewed - Confirmed')}</option>
            <option value="Reviewed - Disagreed">{tr('Reviewed - Disagreed')}</option>
            <option value="Uncertain / Inconclusive">{tr('Uncertain / Inconclusive')}</option>
          </select>
          <input type="text" value={patientOrSample} onChange={e => setPatientOrSample(e.target.value)} placeholder={tr('Patient or Sample ID…')} aria-label={tr('Filter Patient or Sample ID')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
          <button type="button" className="lab-primary" onClick={loadAnalytics}><Search size={15} />{tr('Apply')}</button>
        </div>
      </section>

      {error && <div className="lab-warning" role="alert">{tr(error)} <button type="button" className="lab-row-link" style={{ marginLeft: '8px' }} onClick={loadAnalytics}>{tr('Retry')}</button></div>}
      {loading && <p className="lab-muted">{tr('Computing analytics from database…')}</p>}

      {data && (
        <>
          {/* Overview Cards */}
          <section className="lab-stats" aria-label={tr('Overview summary cards')}>
            <article className="lab-stat"><strong>{ov.total_analyses}</strong><span>{tr('Total image analyses')}</span></article>
            <article className="lab-stat"><strong>{ov.total_samples}</strong><span>{tr('Total samples')}</span></article>
            <article className="lab-stat"><strong>{ov.total_detected_rbcs}</strong><span>{tr('RBC candidates detected')}</span></article>
            <article className="lab-stat"><strong>{ov.total_classified_rbcs}</strong><span>{tr('Classified RBCs')}</span></article>
            <article className="lab-stat"><strong>{ov.total_unclassified_rbcs}</strong><span>{tr('Unclassified RBCs')}</span></article>
            <article className="lab-stat"><strong>{ov.total_reviewed_analyses}</strong><span>{tr('Human-reviewed')}</span></article>
            <article className="lab-stat"><strong>{ov.total_pending_reviews}</strong><span>{tr('Pending reviews')}</span></article>
            <article className="lab-stat"><strong style={{ fontSize: '0.9rem' }}>{ov.deployed_model_version}</strong><span>{tr('Deployed model')}</span></article>
          </section>

          {/* Dataset & Morphology Charts */}
          <div className="lab-two-col">
            <section className="lab-card">
              <h2><BarChart3 size={18} style={{ verticalAlign: 'middle', marginRight: '6px' }} />{tr('RBC morphology class distribution')}</h2>
              <p className="lab-muted">{rangeLabel} · Unclassified: {ma.unclassified_count ?? 0}</p>
              {!(ma.class_distribution || []).some(d => d.count > 0) ? <p className="lab-empty">{tr('No classified RBC data for selected filters.')}</p> : (
                <div style={{ width: '100%', height: 240 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={ma.class_distribution} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={78} label={({ name, percent }) => `${name}: ${percent}%`}>
                        {ma.class_distribution.map((entry, idx) => <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />)}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
              <small className="lab-muted">{ma.note}</small>
            </section>

            <section className="lab-card">
              <h2>{tr('Confidence score distribution')}</h2>
              <p className="lab-muted">{rangeLabel}</p>
              {!(ma.confidence_histogram || []).some(d => d.count > 0) ? <p className="lab-empty">{tr('No confidence scores available.')}</p> : (
                <div style={{ width: '100%', height: 240 }}>
                  <ResponsiveContainer>
                    <BarChart data={ma.confidence_histogram}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="bucket" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="count" fill="#5586cc" name="RBC Count" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          <div className="lab-two-col">
            <section className="lab-card">
              <h2>{tr('Analyses & RBC detections over time')}</h2>
              <p className="lab-muted">{rangeLabel}</p>
              {!(ds.analyses_over_time || []).length ? <p className="lab-empty">{tr('No time-series data for selected filters.')}</p> : (
                <div style={{ width: '100%', height: 240 }}>
                  <ResponsiveContainer>
                    <LineChart data={ds.analyses_over_time}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="analyses" stroke="#0e9f90" strokeWidth={2} name="Analyses" />
                      <Line type="monotone" dataKey="classified" stroke="#5586cc" strokeWidth={2} name="Classified RBCs" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="lab-card">
              <h2>{tr('Human review & quality distribution')}</h2>
              <p className="lab-muted">
                Reviewed: {hr.reviewed_analyses} · Pending: {hr.pending_reviews} · Confirmed: {hr.confirmed} · Disagreed: {hr.disagreed} · Inconclusive: {hr.inconclusive} · Per-cell corrections: {hr.per_cell_corrections_count}
              </p>
              {!(ds.quality_distribution || []).length ? <p className="lab-empty">{tr('No quality records available.')}</p> : (
                <div style={{ width: '100%', height: 220 }}>
                  <ResponsiveContainer>
                    <BarChart data={[
                      { label: 'Confirmed', count: hr.confirmed || 0 },
                      { label: 'Disagreed', count: hr.disagreed || 0 },
                      { label: 'Inconclusive', count: hr.inconclusive || 0 },
                      { label: 'Pending', count: hr.pending_reviews || 0 },
                    ]}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#0e9f90" name="Analyses" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Model Performance Analytics */}
          <section className="lab-card">
            <h2>{tr('Model performance analytics (held-out test evaluation)')}</h2>
            <p className="lab-muted">{mp.dataset_split} · {mp.limitation_note}</p>
            {!mp.available ? <p className="lab-empty">{tr('Not evaluated')}</p> : (
              <>
                <div style={{ width: '100%', height: 250, marginBottom: '12px' }}>
                  <ResponsiveContainer>
                    <BarChart data={mp.models}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="model_name" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 1]} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="accuracy" fill="#5586cc" name="Accuracy" />
                      <Bar dataKey="recall" fill="#0e9f90" name="Recall" />
                      <Bar dataKey="f1" fill="#d97706" name="F1-Score" />
                      <Bar dataKey="roc_auc" fill="#6366f1" name="ROC-AUC" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="lab-table-wrap">
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Model</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>F1</th><th>ROC-AUC</th><th>Confusion Matrix (TN/FP/FN/TP)</th><th>Eval Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mp.models.map(m => (
                        <tr key={m.model_name}>
                          <td><strong>{m.model_name}</strong></td>
                          <td>{m.accuracy != null ? `${(m.accuracy * 100).toFixed(2)}%` : 'Not evaluated'}</td>
                          <td>{m.precision != null ? `${(m.precision * 100).toFixed(2)}%` : 'Not evaluated'}</td>
                          <td>{m.recall != null ? `${(m.recall * 100).toFixed(2)}%` : 'Not evaluated'}</td>
                          <td>{m.f1 != null ? m.f1 : 'Not evaluated'}</td>
                          <td>{m.roc_auc != null ? m.roc_auc : 'Not evaluated'}</td>
                          <td><code>{m.confusion_matrix ? `${m.confusion_matrix.tn}/${m.confusion_matrix.fp}/${m.confusion_matrix.fn}/${m.confusion_matrix.tp}` : 'Not evaluated'}</code></td>
                          <td>{m.evaluation_date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
