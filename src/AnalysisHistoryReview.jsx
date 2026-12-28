import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ClipboardCheck, Download, FileText, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from './auth';
import { apiUrl, fetchJsonWithTimeout, isAbortOrTimeoutError } from './apiBase';
import { useI18n } from './i18n';
import BackendStatusBanner from './BackendStatusBanner';
import './lab-workspace.css';

export default function AnalysisHistoryReview() {
  const { tr } = useI18n();
  const { role, session } = useAuth();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id') || '';
  const activeRole = role?.id || 'lab';
  const token = session?.token || '';
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  const roleLabel = activeRole === 'doctor' ? 'Doctor Review Workspace' : 'Lab Technician Review Workspace';

  const [q, setQ] = useState('');
  const [patientFilter, setPatientFilter] = useState('');
  const [category, setCategory] = useState('All');
  const [reviewStatus, setReviewStatus] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortMode, setSortMode] = useState('priority');

  const [rows, setRows] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');

  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [reviewerName, setReviewerName] = useState(role?.person || '');
  const [nextStatus, setNextStatus] = useState('Reviewed - Confirmed');
  const [agreement, setAgreement] = useState('Confirmed');
  const [commentText, setCommentText] = useState('');
  const [corrections, setCorrections] = useState({});
  const [reviewMsg, setReviewMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pdfMsg, setPdfMsg] = useState('');

  async function fetchHistory() {
    setLoadingList(true);
    setListError('');
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (patientFilter.trim()) qs.set('patient_id', patientFilter.trim());
      if (category !== 'All') qs.set('category', category);
      if (reviewStatus !== 'All') qs.set('review_status', reviewStatus);
      if (dateFrom) qs.set('date_from', dateFrom);
      if (dateTo) qs.set('date_to', dateTo);
      const { response: resp, data } = await fetchJsonWithTimeout(`/api/v1/analyses?${qs.toString()}`, {
        headers: authHeaders,
      }, 15000);
      if (!resp.ok) throw new Error(data.detail || 'Could not load analysis history.');
      setRows(data.analyses || []);
    } catch (err) {
      if (isAbortOrTimeoutError(err)) {
        setListError('Request timed out while loading analysis history. Please retry.');
      } else {
        setListError(err instanceof TypeError ? 'Backend unreachable. Start the local backend server and retry.' : err.message);
      }
    } finally {
      setLoadingList(false);
    }
  }

  async function fetchDetail(id) {
    if (!id) { setDetail(null); setDetailError(''); return; }
    setLoadingDetail(true);
    setDetailError('');
    setReviewMsg('');
    setPdfMsg('');
    setCorrections({});
    try {
      const { response: resp, data } = await fetchJsonWithTimeout(`/api/v1/analyses/${encodeURIComponent(id)}`, {
        headers: authHeaders,
      }, 15000);
      if (!resp.ok) throw new Error(data.detail || 'Could not load analysis details.');
      setDetail(data);
      setNextStatus(data.review_status === 'Pending Expert Review' ? 'Reviewed - Confirmed' : data.review_status);
    } catch (err) {
      setDetail(null);
      if (isAbortOrTimeoutError(err)) {
        setDetailError('Request timed out while loading analysis details. Please retry.');
      } else {
        setDetailError(err instanceof TypeError ? 'Backend unreachable. Start the local backend server and retry.' : err.message);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => { fetchHistory(); }, [category, reviewStatus, dateFrom, dateTo]);
  useEffect(() => { fetchDetail(selectedId); }, [selectedId]);

  async function submitReviewPayload(statusVal, agreementVal, commentVal, cellCorrections = []) {
    if (!detail || !reviewerName.trim()) return;
    setSubmitting(true);
    setReviewMsg('');
    try {
      const { response: resp, data } = await fetchJsonWithTimeout(`/api/v1/analyses/${encodeURIComponent(detail.analysis_id)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          reviewer_name: reviewerName.trim(),
          reviewer_id: activeRole.toUpperCase(),
          review_status: statusVal,
          ai_agreement: agreementVal,
          comment_text: commentVal || null,
          cell_corrections: cellCorrections,
        }),
      }, 15000);
      if (!resp.ok) throw new Error(data.detail || 'Failed to save human review.');
      setCommentText('');
      setReviewMsg('Human review saved. Original AI predictions remain preserved.');
      await fetchDetail(detail.analysis_id);
      await fetchHistory();
    } catch (err) {
      setReviewMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReview(event) {
    event.preventDefault();
    const cellCorrections = Object.entries(corrections)
      .filter(([, val]) => val && val.corrected_morphology && val.corrected_morphology !== val.original_morphology)
      .map(([cellId, val]) => ({
        cell_id: Number(cellId),
        original_morphology: val.original_morphology,
        corrected_morphology: val.corrected_morphology,
      }));
    await submitReviewPayload(nextStatus, agreement, commentText.trim(), cellCorrections);
  }

  async function ensurePdf() {
    if (!detail) return;
    setPdfMsg('');
    try {
      const { response: resp, data } = await fetchJsonWithTimeout('/api/v1/reports/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          analysis_id: detail.analysis_id,
          report_type: 'pdf',
          patient_id: detail.patient_id || null,
          sample_id: detail.sample_id || null,
          human_review_status: detail.review_status,
          reviewer_name: reviewerName.trim() || null,
        }),
      }, 30000);
      if (!resp.ok) throw new Error(data.detail || 'PDF generation failed.');
      setPdfMsg('PDF report ready.');
      await fetchDetail(detail.analysis_id);
    } catch (err) {
      setPdfMsg(err.message);
    }
  }

  const canReview = activeRole === 'doctor' || activeRole === 'lab';
  const payload = detail?.payload || {};
  const finalResult = ['INCONCLUSIVE', 'POSITIVE', 'NEGATIVE', 'ANALYSIS_FAILED'].includes(payload.final_result)
    ? payload.final_result
    : 'INCONCLUSIVE';
  const hasFinal = ['POSITIVE', 'NEGATIVE'].includes(finalResult);
  const imageResult = ['Positive', 'Negative'].includes(payload.image_cnn_prediction?.prediction)
    ? payload.image_cnn_prediction.prediction
    : null;
  const resultLabel = hasFinal
    ? finalResult
    : (imageResult || (finalResult === 'INCONCLUSIVE' ? 'Inconclusive' : (payload.screening_result || finalResult)));
  const resultTone = /^positive$/i.test(resultLabel) ? 'positive' : /^negative$/i.test(resultLabel) ? 'negative' : 'other';
  const policyActive = ['ACTIVE', 'VALIDATED'].includes(payload.decision_policy?.status);
  const policyDetail = policyActive
    ? (payload.screening_result || payload.decision_policy?.rule || 'Active decision policy applied.')
    : 'CNN class mapping and training preprocessing are unverified; no validated final decision policy is available.';
  const rawCounts = payload.morphology_counts || {};
  const counts = finalResult === 'NEGATIVE' && (rawCounts.Elongated ?? 0) > 0
    ? { ...rawCounts, Elongated: 0, Other: (rawCounts.Other ?? 0) + (rawCounts.Elongated ?? 0) }
    : rawCounts;
  const showDoctorConsult = finalResult === 'POSITIVE' || (!hasFinal && (resultTone === 'positive' || (counts.Elongated ?? 0) > 0));
  const pdfReport = (detail?.reports || []).find(r => r.report_type === 'pdf');
  const sortedRows = sortMode === 'priority'
    ? [...rows].sort((a, b) => {
        const aPend = a.review_status === 'Pending Expert Review' ? 1 : 0;
        const bPend = b.review_status === 'Pending Expert Review' ? 1 : 0;
        if (aPend !== bPend) return bPend - aPend;
        const aElong = a.elongated_count || (a.prediction_category === 'Positive' || a.prediction_category === 'Elongated Present' ? 1 : 0);
        const bElong = b.elongated_count || (b.prediction_category === 'Positive' || b.prediction_category === 'Elongated Present' ? 1 : 0);
        if (aElong !== bElong) return bElong - aElong;
        return String(b.created_at).localeCompare(String(a.created_at));
      })
    : rows;

  return (
    <div className="lab-page">
      <header className="lab-heading">
        <div>
          <span className="lab-eyebrow">{tr(roleLabel.toUpperCase())}</span>
          <h1>{tr('Analysis history & human review')}</h1>
          <p>{tr('Search saved blood smear analyses, inspect Grad-CAM visualizations, and record separate human reviews without overwriting original AI predictions.')}</p>
        </div>
        <Link className="lab-row-link" to="/analysis"><ArrowLeft size={16} />{tr('Back to AI analysis')}</Link>
      </header>

      <div className="lab-demo-note">
        <ShieldCheck size={17} aria-hidden="true" />
        {tr('Role-based access active. Human reviews are stored separately from original CNN predictions and are not a laboratory-confirmed diagnosis.')}
      </div>
      <BackendStatusBanner compact />

      {!selectedId ? (
        <section className="lab-card" aria-label={tr('Analysis history filters and table')}>
          <div className="lab-section-heading">
            <div>
              <h2>{tr('Saved analysis records')} ({rows.length})</h2>
              <p>{tr('Filter by date range, prediction category, review status, or Patient ID.')}</p>
            </div>
            <button type="button" className="lab-row-link" onClick={fetchHistory}>{tr('Refresh')}</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px', marginBottom: '12px' }}>
            <input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('Search ID or image…')} aria-label={tr('Search analysis ID or image')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            <input type="text" value={patientFilter} onChange={e => setPatientFilter(e.target.value)} placeholder={tr('Filter Patient ID…')} aria-label={tr('Filter Patient ID')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            <select value={category} onChange={e => setCategory(e.target.value)} aria-label={tr('Filter prediction category')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
              <option value="All">{tr('All categories')}</option>
              <option value="Elongated Present">{tr('Elongated Present')}</option>
              <option value="Circular Dominant">{tr('Circular Dominant')}</option>
              <option value="Other Dominant">{tr('Other Dominant')}</option>
              <option value="No Classified Cells">{tr('No Classified Cells')}</option>
            </select>
            <select value={reviewStatus} onChange={e => setReviewStatus(e.target.value)} aria-label={tr('Filter review status')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
              <option value="All">{tr('All review statuses')}</option>
              <option value="Pending Expert Review">{tr('Pending Expert Review')}</option>
              <option value="Reviewed - Confirmed">{tr('Reviewed - Confirmed')}</option>
              <option value="Reviewed - Disagreed">{tr('Reviewed - Disagreed')}</option>
              <option value="Uncertain / Inconclusive">{tr('Uncertain / Inconclusive')}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} aria-label={tr('Date from')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} aria-label={tr('Date to')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            <select value={sortMode} onChange={e => setSortMode(e.target.value)} aria-label={tr('Sort order')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
              <option value="priority">{tr('Priority (Urgent Pending First)')}</option>
              <option value="recent">{tr('Newest First')}</option>
            </select>
            <button type="button" className="lab-primary" onClick={fetchHistory}><Search size={16} />{tr('Search')}</button>
          </div>

          {listError && <div className="lab-warning" role="alert">{tr(listError)} <button type="button" className="lab-row-link" style={{ marginLeft: '8px' }} onClick={fetchHistory}>{tr('Retry')}</button></div>}
          {loadingList ? <p className="lab-muted">{tr('Loading analysis history…')}</p> : !rows.length ? (
            <p className="lab-empty">{tr('No matching analysis records found.')}</p>
          ) : (
            <div className="lab-table-wrap">
              <table className="lab-table">
                <thead>
                  <tr>
                    <th>{tr('Analysis ID')}</th>
                    <th>{tr('Patient ID')}</th>
                    <th>{tr('Date')}</th>
                    <th>{tr('Category')}</th>
                    <th>{tr('Review Status')}</th>
                    <th>{tr('Model Version')}</th>
                    <th>{tr('Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map(row => {
                    const pdf = (row.reports || []).find(rp => rp.report_type === 'pdf');
                    const rowOutcome = row.screening_result || row.prediction_category || '';
                    const rowTone = /positive|elongated present/i.test(rowOutcome) ? 'positive' : /negative/i.test(rowOutcome) ? 'negative' : 'other';
                    const isUrgent = row.review_status === 'Pending Expert Review' && (rowTone === 'positive' || (row.elongated_count || 0) > 0);
                    return (
                      <tr key={row.analysis_id} style={isUrgent ? { background: '#fef2f2' } : undefined}>
                        <td data-label={tr('Analysis ID')}>
                          <code>{row.analysis_id.slice(0, 8)}</code>
                          {isUrgent && <span style={{ marginLeft: '6px', padding: '2px 6px', borderRadius: '999px', background: '#dc2626', color: '#fff', fontSize: '0.68rem', fontWeight: 700 }}>{tr('Urgent')}</span>}
                          <br /><small>{row.image_name}</small>
                        </td>
                        <td data-label={tr('Patient ID')}>{row.patient_id || 'Not provided'}</td>
                        <td data-label={tr('Date')}>{row.created_at.slice(0, 10)}</td>
                        <td data-label={tr('Category')}>
                          {row.prediction_category}
                          <span className={`lab-status ${rowTone}`} style={{ marginLeft: '6px' }}>{tr(rowTone === 'positive' ? 'Positive' : rowTone === 'negative' ? 'Negative' : 'Inconclusive')}</span>
                        </td>
                        <td data-label={tr('Review Status')}><span className="lab-status neutral">{tr(row.review_status)}</span></td>
                        <td data-label={tr('Model Version')}><small>{row.model_version}</small></td>
                        <td data-label={tr('Actions')}>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <button type="button" className="lab-row-link" onClick={() => setParams({ id: row.analysis_id })}>{tr('View & Review')}</button>
                            {pdf && <a className="lab-row-link" href={`${apiUrl(pdf.download_url)}${token ? `?token=${encodeURIComponent(token)}` : ''}`} target="_blank" rel="noreferrer"><Download size={14} />{tr('PDF')}</a>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="lab-card" aria-label={tr('Human review workspace')}>
          <div className="lab-section-heading">
            <div>
              <h2>{tr('Case Review')}: <code>{selectedId.slice(0, 8)}</code></h2>
              <p>{detail ? `${detail.image_name} · ${tr('Patient ID')}: ${detail.patient_id || 'Not provided'} · ${detail.created_at.slice(0, 19).replace('T', ' ')} UTC` : tr('Loading…')}</p>
            </div>
            <button type="button" className="lab-row-link" onClick={() => setParams({})}><ArrowLeft size={15} />{tr('All history')}</button>
          </div>

          {loadingDetail ? <p className="lab-muted">{tr('Loading analysis details…')}</p> : detailError ? (
            <div className="lab-warning" role="alert">
              {tr(detailError)}{' '}
              <button type="button" className="lab-row-link" style={{ marginLeft: '8px' }} onClick={() => fetchDetail(selectedId)}>{tr('Retry')}</button>
            </div>
          ) : !detail ? (
            <p className="lab-empty">{tr('Analysis record unavailable.')}</p>
          ) : (
            <div className="lab-two-col">
              <div>
                <div className={`lab-result-box ${resultTone}`}>
                  {tr('Screening Result')}: {tr(resultLabel)} · {tr(policyDetail)}
                </div>
                {showDoctorConsult && (
                  <div className="lab-result-box positive" role="alert" style={{ marginTop: 0 }}>
                    {tr('Doctor consultation required: If sickle cell features are detected or suspected, the patient must seek a qualified doctor’s consultation promptly for confirmatory testing (such as Hb electrophoresis / HPLC) and medical care.')}
                  </div>
                )}
                <div className="lab-findings">
                  <div><span>{tr('Detected candidates')}</span><strong>{detail.detected_candidates}</strong></div>
                  <div><span>{tr('Classified')}</span><strong>{detail.classified_candidates}</strong></div>
                  <div><span>{tr('Unclassified')}</span><strong>{detail.unclassified_candidates}</strong></div>
                  <div><span>{tr('CNN Circular candidates (provisional)')}</span><strong>{counts.Circular ?? 0}</strong></div>
                  <div><span>{tr('CNN Elongated candidates (provisional)')}</span><strong>{counts.Elongated ?? 0}</strong></div>
                  <div><span>{tr('CNN Other candidates (provisional)')}</span><strong>{counts.Other ?? 0}</strong></div>
                </div>
                <p className="lab-muted" style={{ marginTop: '8px' }}>
                  <strong>{tr('Quality')}:</strong> {detail.image_quality_status} · <strong>{tr('Model')}:</strong> {detail.model_version}
                </p>

                <div style={{ marginTop: '12px', padding: '12px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc' }} aria-label={tr('10-Second Visual Verification')}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                    <strong style={{ color: '#0f172a', fontSize: '0.92rem' }}>{tr('10-Second Visual Verification')}</strong>
                    <span className="lab-muted" style={{ fontSize: '0.78rem' }}>
                      <strong style={{ color: '#16a34a' }}>■ {tr('CNN Circular')} ({counts.Circular ?? 0})</strong> · <strong style={{ color: '#d97706' }}>■ {tr('CNN elongated candidate')} ({counts.Elongated ?? 0})</strong>
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
                    {detail.original_preview_b64 && (
                      <figure style={{ margin: 0, position: 'relative' }}>
                        <div style={{ position: 'relative', borderRadius: '8px', overflow: 'hidden', border: '1px solid #d8e1ea' }}>
                          <img src={detail.original_preview_b64} alt={tr('Original blood smear with bounding boxes')} style={{ width: '100%', display: 'block' }} />
                        </div>
                        <figcaption className="lab-muted">{tr('Original image. CNN candidate centers are provisional and are not validated bounding boxes.')}</figcaption>
                      </figure>
                    )}
                    {detail.gradcam_overlay_b64 && (
                      <figure style={{ margin: 0 }}>
                        <img src={detail.gradcam_overlay_b64} alt={tr('Grad-CAM overlay')} style={{ width: '100%', borderRadius: '8px', border: '1px solid #d8e1ea', display: 'block' }} />
                        <figcaption className="lab-muted">{tr('Grad-CAM spatial activation')}</figcaption>
                      </figure>
                    )}
                  </div>
                  {canReview && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                      <button type="button" className="lab-primary" disabled={submitting} onClick={() => submitReviewPayload('Reviewed - Confirmed', 'Confirmed', 'Verified via quick visual review.')}>
                        <CheckCircle2 size={15} />{tr('Confirm Screening Flag')}
                      </button>
                      <button type="button" className="lab-row-link" disabled={submitting} onClick={() => submitReviewPayload('Reviewed - Disagreed', 'Disagreed', 'Disagreed via quick visual review.')}>
                        {tr('Disagree (Normal)')}
                      </button>
                      <button type="button" className="lab-row-link" disabled={submitting} onClick={() => submitReviewPayload('Uncertain / Inconclusive', 'Inconclusive', 'Marked inconclusive for confirmatory testing.')}>
                        {tr('Mark Inconclusive')}
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                  {pdfReport && <a className="lab-primary" href={`${apiUrl(pdfReport.download_url)}${token ? `?token=${encodeURIComponent(token)}` : ''}`}><Download size={16} />{tr('Download report')}</a>}
                  <button type="button" className="lab-row-link" onClick={ensurePdf}><FileText size={16} />{tr(pdfReport ? 'Generate PDF Again' : 'Generate PDF Report')}</button>
                  {pdfMsg && <span className="lab-muted">{tr(pdfMsg)}</span>}
                </div>

                <h3 style={{ marginTop: '14px' }}>{tr('Per-cell AI predictions & human corrections (top 15)')}</h3>
                <p className="lab-muted">{tr('Original AI predictions are never overwritten; corrections are stored separately.')}</p>
                <div className="lab-table-wrap">
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>{tr('Cell')}</th>
                        <th>{tr('Original AI')}</th>
                        <th>{tr('CNN max score (uncalibrated)')}</th>
                        {canReview && <th>{tr('Human Correction')}</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.model_predictions || []).slice(0, 15).map(p => (
                        <tr key={p.cell_id}>
                          <td data-label={tr('Cell')}>#{p.cell_id}</td>
                          <td data-label={tr('Original AI')}><strong>{p.original_morphology}</strong></td>
                          <td data-label={tr('CNN max score (uncalibrated)')}>{p.original_confidence_pct != null ? `${p.original_confidence_pct}%` : 'N/A'}</td>
                          {canReview && (
                            <td data-label={tr('Human Correction')}>
                              <select
                                value={corrections[p.cell_id]?.corrected_morphology || p.original_morphology}
                                aria-label={`Correction for cell ${p.cell_id}`}
                                onChange={e => setCorrections(prev => ({
                                  ...prev,
                                  [p.cell_id]: { original_morphology: p.original_morphology, corrected_morphology: e.target.value },
                                }))}
                              >
                                <option value="Not Classified">Not Classified</option>
                                <option value="Circular">Circular</option>
                                <option value="Elongated">Elongated</option>
                                <option value="Other">Other</option>
                              </select>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                {canReview ? (
                  <form className="lab-form single" onSubmit={submitReview}>
                    <h3><ClipboardCheck size={17} style={{ verticalAlign: 'middle', marginRight: '6px' }} />{tr(activeRole === 'doctor' ? 'Doctor Review Decision' : 'Lab Technician Review Decision')}</h3>
                    <label>{tr('Reviewer name')}<input type="text" required value={reviewerName} onChange={e => setReviewerName(e.target.value)} /></label>
                    <label>{tr('Review status')}
                      <select value={nextStatus} onChange={e => setNextStatus(e.target.value)}>
                        <option value="Reviewed - Confirmed">{tr('Reviewed - Confirmed')}</option>
                        <option value="Reviewed - Disagreed">{tr('Reviewed - Disagreed')}</option>
                        <option value="Uncertain / Inconclusive">{tr('Uncertain / Inconclusive')}</option>
                        <option value="Pending Expert Review">{tr('Pending Expert Review')}</option>
                      </select>
                    </label>
                    <label>{tr('AI screening agreement')}
                      <select value={agreement} onChange={e => setAgreement(e.target.value)}>
                        <option value="Confirmed">{tr('Confirm AI screening result')}</option>
                        <option value="Disagreed">{tr('Disagree with AI screening result')}</option>
                        <option value="Uncertain">{tr('Mark uncertain / inconclusive')}</option>
                      </select>
                    </label>
                    <label>{tr('Reviewer comments')}
                      <textarea rows={3} value={commentText} onChange={e => setCommentText(e.target.value)} placeholder={tr('Add clinical or technical review notes…')} />
                    </label>
                    <button type="submit" className="lab-primary" disabled={submitting}>
                      <CheckCircle2 size={16} />{tr(submitting ? 'Saving review…' : 'Submit Human Review')}
                    </button>
                    {reviewMsg && <p className="lab-muted" role="status">{tr(reviewMsg)}</p>}
                  </form>
                ) : (
                  <p className="lab-warning">{tr('Read-only access: only Doctor and Lab Technician roles can submit reviews.')}</p>
                )}

                <div className="lab-quality" style={{ marginTop: '14px' }}>
                  <h3>{tr('Review & audit history')} ({(detail.reviews || []).length})</h3>
                  {!(detail.reviews || []).length ? <p className="lab-muted">{tr('No human reviews recorded yet.')}</p> : (detail.reviews || []).map(rv => (
                    <div key={rv.review_id} style={{ borderBottom: '1px solid #e2e8f0', padding: '6px 0' }}>
                      <p className="lab-muted" style={{ margin: 0 }}>
                        <strong>{rv.reviewer_name}</strong> ({rv.reviewer_role}) · <strong>{rv.review_status}</strong> · AI: {rv.ai_agreement}
                      </p>
                      <small>{rv.reviewed_at.slice(0, 19).replace('T', ' ')} UTC · {rv.cell_corrections?.length || 0} cell corrections</small>
                    </div>
                  ))}
                  {(detail.comments || []).map(c => (
                    <p key={c.comment_id} className="lab-muted" style={{ margin: '6px 0 0 0' }}>
                      <strong>{c.author_name}:</strong> {c.comment_text}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
