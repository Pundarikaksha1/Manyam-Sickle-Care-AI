import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Camera, CheckCircle2, Eye, EyeOff, FileText, FlaskConical, Microscope, Plus, RotateCcw, ShieldCheck, UploadCloud, ZoomIn, ZoomOut } from 'lucide-react';
import CameraCapture from './CameraCapture';
import BackendStatusBanner from './BackendStatusBanner';
import { useApp } from './appContext';
import { useAuth } from './auth';
import { apiUrl, fetchJsonWithTimeout, fetchWithTimeout, getBackendUnavailableMessage, isAbortOrTimeoutError } from './apiBase';
import { useI18n } from './i18n';
import './lab-workspace.css';

const LabContext = createContext(null);
const initialSamples = [
  { sampleId: 'LAB-2401', patientId: 'MS-2043', collectionDate: '2026-12-05', status: 'Received', source: 'ASHA worker', analysis: null, result: null, submitted: false },
  { sampleId: 'LAB-2402', patientId: 'MS-2041', collectionDate: '2026-12-02', status: 'Received', source: 'ASHA worker', analysis: null, result: null, submitted: false },
  { sampleId: 'LAB-2403', patientId: 'MS-2042', collectionDate: '2026-12-04', status: 'Received', source: 'Lab sample', analysis: null, result: { test: 'HPLC', testDate: '2026-12-04', values: 'Illustrative HbA 96%, HbA2 3%, HbF 1%', observations: 'Synthetic reference values for clinician review.' }, submitted: false },
  { sampleId: 'LAB-2404', patientId: 'MS-2044', collectionDate: '2026-12-06', status: 'Received', source: 'Lab sample', analysis: null, result: { test: 'Complete blood count', testDate: '2026-12-06', values: 'Illustrative haemoglobin 11.8 g/dL', observations: 'Synthetic laboratory observation.' }, submitted: true },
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
function displayMorphologyLabel(cls) {
  if (cls === 'Circular') return 'Circular (provisional)';
  if (cls === 'Elongated') return 'Elongated (provisional)';
  if (cls === 'Other') return 'Other (provisional)';
  return cls || 'Not Classified';
}
function normalizeRbcDetections(analysis) {
  const status = analysis?.detection_status;
  const hasErrors = Array.isArray(analysis?.detector_errors) && analysis.detector_errors.length > 0;
  if (!analysis || status === 'failed' || status === 'model_unavailable' || hasErrors) {
    return [];
  }
  if (Array.isArray(analysis.detections)) {
    return analysis.detections.filter(d => d && Array.isArray(d.bbox_xyxy || d.bbox) && (d.bbox_xyxy || d.bbox).length === 4);
  }
  const cands = Array.isArray(analysis.candidates) ? analysis.candidates : [];
  const w = Number(analysis.image_dimensions?.width || analysis.image_width || 0);
  const h = Number(analysis.image_dimensions?.height || analysis.image_height || 0);
  return cands
    .filter(c => c && (Array.isArray(c.bbox_xyxy || c.bbox) || (Number.isFinite(c.X) && Number.isFinite(c.Y))))
    .map((c, idx) => {
      let box = c.bbox_xyxy || c.bbox;
      if (!Array.isArray(box) || box.length !== 4) {
        const size = Math.max(8, Number(c['Crop Size'] || 32));
        const half = size / 2;
        const x1 = Math.max(0, Math.round(Number(c.X) - half));
        const y1 = Math.max(0, Math.round(Number(c.Y) - half));
        const x2 = w > 0 ? Math.min(w, Math.round(Number(c.X) + half)) : Math.round(Number(c.X) + half);
        const y2 = h > 0 ? Math.min(h, Math.round(Number(c.Y) + half)) : Math.round(Number(c.Y) + half);
        box = [x1, y1, Math.max(x1 + 1, x2), Math.max(y1 + 1, y2)];
      }
      const conf = Number(c['Localization Score'] ?? 0);
      return {
        cell_id: c['Cell ID'] || idx + 1,
        class_label: 'RBC',
        bbox_xyxy: box,
        confidence: Math.max(0, Math.min(1, conf)),
        provisional_morphology: c.Morphology,
        partially_visible: Array.isArray(c.Issues) && c.Issues.includes('Incomplete Edge Cell'),
      };
    });
}
function CandidateResultImage({ analysis, previewSrc = '' }) {
  const { tr } = useI18n();
  const image = analysis.explainability?.original_image || previewSrc || analysis.preview_src || '';
  const detections = normalizeRbcDetections(analysis);
  const detectorErrors = Array.isArray(analysis.detector_errors) ? analysis.detector_errors : [];
  const detectorWarnings = Array.isArray(analysis.detector_warnings) ? analysis.detector_warnings : [];
  const detectionStatus = analysis.detection_status || (detections.length ? 'provisional_localizer_fallback' : 'no_detections');
  const hasError = detectionStatus === 'failed' || detectionStatus === 'model_unavailable' || detectorErrors.length > 0;
  const [showBoxes, setShowBoxes] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedCellId, setSelectedCellId] = useState(null);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const dragRef = useRef(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedCellId(detections[0]?.cell_id ?? null);
  }, [analysis.analysis_id, analysis.image, detections.length]);

  const imgW = Number(analysis.image_dimensions?.width || analysis.image_width || naturalSize.width || 0);
  const imgH = Number(analysis.image_dimensions?.height || analysis.image_height || naturalSize.height || 0);
  const detectionCount = Number.isFinite(analysis.detection_count) ? analysis.detection_count : detections.length;
  const selectedDet = detections.find(d => d.cell_id === selectedCellId) || detections[0] || null;
  const strokeWidth = imgW > 0 ? Math.max(1.5, Math.min(6, imgW / 320)) : 2;
  const labelFontSize = imgW > 0 ? Math.max(10, Math.min(36, imgW / 65)) : 12;

  function adjustZoom(delta) {
    setZoom(prev => {
      const next = Math.max(1, Math.min(3, Number((prev + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }
  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }
  function handlePointerDown(event) {
    if (zoom <= 1) return;
    dragRef.current = { x: event.clientX - pan.x, y: event.clientY - pan.y };
  }
  function handlePointerMove(event) {
    if (!dragRef.current) return;
    setPan({ x: event.clientX - dragRef.current.x, y: event.clientY - dragRef.current.y });
  }
  function handlePointerUp() {
    dragRef.current = null;
  }

  return <div className="lab-quality rbc-viewer-card" data-testid="rbc-detection-viewer">
    <div className="rbc-viewer-header">
      <div>
        <h3>{tr('RBC Bounding-Box Viewer')}</h3>
        <p className="rbc-viewer-meta">
          <strong>{tr('Detected RBCs')}:</strong> <span data-testid="rbc-detection-count">{hasError ? 0 : detectionCount}</span>
          {' · '}<strong>{tr('Detection status')}:</strong> <code data-testid="rbc-detection-status">{detectionStatus}</code>
          {analysis.detector_version && <> · <span>{analysis.detector_version}</span></>}
        </p>
      </div>
      <div className="rbc-viewer-controls" role="toolbar" aria-label={tr('Image viewer controls')}>
        <button
          type="button"
          className="rbc-ctrl-btn"
          aria-pressed={showBoxes}
          onClick={() => setShowBoxes(v => !v)}
          data-testid="toggle-bboxes-btn"
        >
          {showBoxes ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
          {tr(showBoxes ? 'Hide boxes' : 'Show boxes')}
        </button>
        <button type="button" className="rbc-ctrl-btn" aria-label={tr('Zoom out')} onClick={() => adjustZoom(-0.5)} disabled={zoom <= 1}>
          <ZoomOut size={15} aria-hidden="true" />
        </button>
        <span className="rbc-zoom-readout" data-testid="rbc-zoom-level">{Math.round(zoom * 100)}%</span>
        <button type="button" className="rbc-ctrl-btn" aria-label={tr('Zoom in')} onClick={() => adjustZoom(0.5)} disabled={zoom >= 3}>
          <ZoomIn size={15} aria-hidden="true" />
        </button>
        <button type="button" className="rbc-ctrl-btn" aria-label={tr('Reset view')} onClick={resetView} disabled={zoom === 1 && pan.x === 0 && pan.y === 0}>
          <RotateCcw size={15} aria-hidden="true" />
          {tr('Reset')}
        </button>
      </div>
    </div>

    {hasError && (
      <div className="lab-warning rbc-viewer-alert" role="alert" data-testid="rbc-detector-error">
        {detectorErrors[0] || tr('RBC bounding-box detection failed or model unavailable. No boxes shown.')}
      </div>
    )}

    {!hasError && detectionCount === 0 && (
      <div className="lab-warning" role="status" data-testid="rbc-empty-state">
        {tr('No individual RBC bounding boxes were detected in this image.')}
      </div>
    )}

    {!hasError && detectorWarnings.length > 0 && (
      <p className="rbc-viewer-warning">{detectorWarnings[0]}</p>
    )}

    {image && (
      <div
        className={`rbc-bbox-viewport${zoom > 1 ? ' is-pannable' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        data-testid="rbc-bbox-viewport"
      >
        <div
          className="rbc-bbox-stage"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: 'center center' }}
          data-testid="rbc-bbox-stage"
        >
          <div
            className="rbc-bbox-canvas"
            style={imgW > 0 && imgH > 0 ? { aspectRatio: `${imgW} / ${imgH}` } : undefined}
          >
            <img
              src={image}
              alt={tr('Original blood smear image')}
              className="rbc-bbox-img"
              draggable={false}
              onLoad={e => setNaturalSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
              data-testid="rbc-original-image"
            />
            {showBoxes && !hasError && detections.length > 0 && imgW > 0 && imgH > 0 && (
              <svg
                className="rbc-bbox-svg"
                viewBox={`0 0 ${imgW} ${imgH}`}
                preserveAspectRatio="none"
                role="img"
                aria-label={tr('RBC bounding-box overlay')}
                data-testid="rbc-bbox-svg"
              >
                {detections.map(det => {
                  const box = det.bbox_xyxy || det.bbox;
                  const [x1, y1, x2, y2] = box;
                  const bw = Math.max(1, x2 - x1);
                  const bh = Math.max(1, y2 - y1);
                  const confPct = Math.round((Number.isFinite(det.confidence) ? det.confidence * 100 : (det.confidence_percent ?? 0)));
                  const isSelected = selectedDet && selectedDet.cell_id === det.cell_id;
                  return (
                    <g
                      key={det.cell_id}
                      className={`rbc-bbox-group${isSelected ? ' is-selected' : ''}`}
                      data-testid={`rbc-bbox-${det.cell_id}`}
                      data-cell-id={det.cell_id}
                      data-bbox={`${x1},${y1},${x2},${y2}`}
                      onClick={e => { e.stopPropagation(); setSelectedCellId(det.cell_id); }}
                    >
                      <rect
                        x={x1}
                        y={y1}
                        width={bw}
                        height={bh}
                        strokeWidth={isSelected ? strokeWidth * 1.6 : strokeWidth}
                        vectorEffect="non-scaling-stroke"
                        className="rbc-bbox-rect"
                      />
                      <text
                        x={x1}
                        y={Math.max(labelFontSize, y1 - 3)}
                        fontSize={labelFontSize}
                        className="rbc-bbox-label"
                      >
                        #{det.cell_id} · RBC {confPct}%
                      </text>
                      <title>{`Cell #${det.cell_id} | RBC (${confPct}%) | Box [${x1}, ${y1}, ${x2}, ${y2}]`}</title>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </div>
      </div>
    )}

    {selectedDet && showBoxes && !hasError && (
      <div className="rbc-selected-inspector" data-testid="rbc-selected-inspector">
        <strong>#{selectedDet.cell_id} · {selectedDet.class_label || 'RBC'}</strong>
        {' · '}
        <span>{tr('Confidence')}: {Math.round((Number.isFinite(selectedDet.confidence) ? selectedDet.confidence * 100 : (selectedDet.confidence_percent ?? 0)))}%</span>
        {' · '}
        <span>{tr('Box')}: [{(selectedDet.bbox_xyxy || selectedDet.bbox).join(', ')}] px</span>
        {selectedDet.overlapping_cell && <span className="rbc-overlap-pill"> · {tr('Overlapping RBC')}</span>}
        {selectedDet.provisional_morphology && (
          <span className="rbc-morph-note"> · {tr('Experimental morphology note')}: {displayMorphologyLabel(selectedDet.provisional_morphology)}</span>
        )}
      </div>
    )}

    <small>{tr('Bounding boxes indicate single-class RBC localization only and do not confirm sickle cell disease.')}</small>
  </div>;
}

function hasIntegrityFields(result) {
  return Boolean(result && typeof result.analysis_id === 'string' && result.analysis_id &&
    ['INCONCLUSIVE', 'POSITIVE', 'NEGATIVE', 'ANALYSIS_FAILED'].includes(result.analysis_status) &&
    result.final_result === result.analysis_status && Array.isArray(result.cnn_probabilities) &&
    result.image_cnn_prediction && ['Positive', 'Negative'].includes(result.image_cnn_prediction.prediction) &&
    Number.isFinite(result.image_cnn_prediction.positive_probability) &&
    Number.isFinite(result.image_cnn_prediction.positive_threshold) &&
    Array.isArray(result.warnings) && Number.isInteger(result.detected_candidates) &&
    Number.isInteger(result.classified_candidates) && Number.isInteger(result.unclassified_candidates));
}

function ExplainabilitySection({ explainability }) {
  const { tr } = useI18n();
  const [compareMode, setCompareMode] = useState('side-by-side');
  const [showOverlay, setShowOverlay] = useState(true);
  if (!explainability) return null;
  if (!explainability.available) {
    return <div className="lab-quality"><h3>{tr('Grad-CAM explainability')}</h3><p className="lab-muted">{tr(explainability.reason || 'Explainability is unavailable for this image.')}</p></div>;
  }
  const cells = Array.isArray(explainability.cell_explanations) ? explainability.cell_explanations : [];
  return <div className="lab-quality" aria-label={tr('Grad-CAM explainability')}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
      <h3 style={{ margin: 0 }}>{tr('Grad-CAM explainability')}</h3>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        <button type="button" className="lab-row-link" onClick={() => setCompareMode(m => m === 'side-by-side' ? 'toggle' : 'side-by-side')}>
          {tr(compareMode === 'side-by-side' ? 'Compare overlay vs original' : 'Show all 3 views')}
        </button>
        {compareMode === 'toggle' && <button type="button" className="lab-row-link" onClick={() => setShowOverlay(v => !v)}>
          {tr(showOverlay ? 'Show original image' : 'Show Grad-CAM overlay')}
        </button>}
      </div>
    </div>
    <p className="lab-muted">
      {tr('Target layer')}: <code>{explainability.target_layer}</code> · {tr('Top CNN candidate')}: <strong>{tr(displayMorphologyLabel(explainability.dominant_predicted_class))}</strong> ({tr('uncalibrated score')} {explainability.dominant_confidence_percent}%)
    </p>
    {compareMode === 'side-by-side' ? (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '10px' }}>
        <figure style={{ margin: 0 }}><img src={explainability.original_image} alt={tr('Original blood smear image')} style={{ width: '100%', borderRadius: '8px', border: '1px solid #d8e1ea' }} /><figcaption className="lab-muted">{tr('Original image')}</figcaption></figure>
        <figure style={{ margin: 0 }}><img src={explainability.heatmap_image} alt={tr('Grad-CAM heatmap')} style={{ width: '100%', borderRadius: '8px', border: '1px solid #d8e1ea' }} /><figcaption className="lab-muted">{tr('Grad-CAM heatmap')}</figcaption></figure>
        <figure style={{ margin: 0 }}><img src={explainability.overlay_image} alt={tr('Grad-CAM heatmap overlay')} style={{ width: '100%', borderRadius: '8px', border: '1px solid #d8e1ea' }} /><figcaption className="lab-muted">{tr('Heatmap overlay')}</figcaption></figure>
      </div>
    ) : (
      <figure style={{ margin: '10px 0 0 0' }}>
        <img src={showOverlay ? explainability.overlay_image : explainability.original_image} alt={tr(showOverlay ? 'Grad-CAM heatmap overlay' : 'Original blood smear image')} style={{ width: '100%', maxWidth: '420px', borderRadius: '8px', border: '1px solid #d8e1ea' }} />
        <figcaption className="lab-muted">{tr(showOverlay ? 'Showing: Grad-CAM overlay' : 'Showing: Original blood smear image')}</figcaption>
      </figure>
    )}
    {cells.length > 0 && (
      <div style={{ marginTop: '12px' }}>
        <p className="lab-muted" style={{ marginBottom: '6px' }}><strong>{tr('RBC-level explanations')} ({cells.length})</strong></p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '8px' }}>
          {cells.map(cell => (
            <div key={cell.cell_id} style={{ padding: '8px', border: '1px solid #d8e1ea', borderRadius: '8px', background: '#fff' }}>
              <div style={{ display: 'flex', gap: '4px' }}>
                <img src={cell.original_crop} alt={`Cell ${cell.cell_id} original`} style={{ width: '50%', borderRadius: '4px' }} />
                <img src={cell.overlay_crop} alt={`Cell ${cell.cell_id} Grad-CAM`} style={{ width: '50%', borderRadius: '4px' }} />
              </div>
              <small style={{ display: 'block', marginTop: '4px' }}><strong>#{cell.cell_id} {tr(displayMorphologyLabel(cell.predicted_class))}</strong> ({tr('uncalibrated score')} {cell.confidence_percent}%)</small>
            </div>
          ))}
        </div>
      </div>
    )}
    <small style={{ display: 'block', marginTop: '8px' }}>{tr(explainability.limitations)}</small>
  </div>;
}

function ReportControls({ analysis, sample }) {
  const { tr } = useI18n();
  const { session } = useAuth();
  const token = session?.token || '';
  const [reviewerName, setReviewerName] = useState('');
  const [reviewerComments, setReviewerComments] = useState('');
  const [pdfReport, setPdfReport] = useState(null);
  const [busy, setBusy] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [historyRows, setHistoryRows] = useState([]);

  useEffect(() => {
    setPdfReport(null);
    setStatusMsg('');
  }, [analysis?.analysis_id]);

  if (!analysis?.analysis_id) return null;

  async function requestReport(reportType) {
    setBusy(reportType);
    setStatusMsg('');
    try {
      const { response: resp, data } = await fetchJsonWithTimeout('/api/v1/reports/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          analysis_id: analysis.analysis_id,
          report_type: reportType,
          patient_id: sample?.patientId || null,
          sample_id: sample?.sampleId || null,
          human_review_status: reviewerName.trim() ? 'Reviewed (Provisional)' : 'Pending Expert Review',
          reviewer_name: reviewerName.trim() || null,
          reviewer_comments: reviewerComments.trim() || null,
        }),
      }, 30000);
      if (!resp.ok) throw new Error(data.detail || 'Report generation failed.');
      if (reportType === 'pdf') {
        setPdfReport(data);
        setStatusMsg(data.duplicate_prevented ? 'Existing PDF report loaded.' : 'PDF report generated.');
      } else {
        const link = document.createElement('a');
        link.href = `${apiUrl(data.download_url)}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
        link.download = data.filename || `report.${reportType === 'pdf' ? 'pdf' : 'csv'}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setStatusMsg(`${reportType === 'csv_summary' ? 'Summary CSV' : 'Per-cell CSV'} exported.`);
      }
      if (showHistory) await loadHistory();
    } catch (err) {
      setStatusMsg(isAbortOrTimeoutError(err) ? 'Report request timed out. Please retry.' : (err.message || 'Could not generate report.'));
    } finally {
      setBusy('');
    }
  }

  async function loadHistory() {
    try {
      const { response: resp, data } = await fetchJsonWithTimeout('/api/v1/reports', { headers: token ? { Authorization: `Bearer ${token}` } : {} }, 15000);
      if (!resp.ok) throw new Error(data.detail || `Could not load report history (HTTP ${resp.status}).`);
      setHistoryRows(data.reports || []);
    } catch (err) {
      setStatusMsg(isAbortOrTimeoutError(err) ? 'Report history request timed out.' : (err.message || 'Could not load report history.'));
    }
  }

  async function toggleHistory() {
    const next = !showHistory;
    setShowHistory(next);
    if (next) await loadHistory();
  }

  return <div className="lab-quality" aria-label={tr('Report generation')}>
    <h3>{tr('PDF & CSV Reports')}</h3>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', marginBottom: '10px' }}>
      <input type="text" value={reviewerName} onChange={e => setReviewerName(e.target.value)} placeholder={tr('Reviewer name (optional)')} aria-label={tr('Reviewer name')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }} />
      <input type="text" value={reviewerComments} onChange={e => setReviewerComments(e.target.value)} placeholder={tr('Reviewer comments (optional)')} aria-label={tr('Reviewer comments')} style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }} />
    </div>
    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
      <button type="button" className="lab-primary" disabled={!!busy} onClick={() => requestReport('pdf')}>{tr(busy === 'pdf' ? 'Generating PDF…' : 'Generate PDF Report')}</button>
      {pdfReport && <a className="lab-primary" href={`${apiUrl(pdfReport.download_url)}${token ? `?token=${encodeURIComponent(token)}` : ''}`} target="_blank" rel="noreferrer" download={pdfReport.filename}>{tr('Download PDF')}</a>}
      <button type="button" className="lab-row-link" disabled={!!busy} onClick={() => requestReport('csv_summary')}>{tr(busy === 'csv_summary' ? 'Exporting…' : 'Export CSV')}</button>
      <button type="button" className="lab-row-link" disabled={!!busy} onClick={() => requestReport('csv_cells')}>{tr(busy === 'csv_cells' ? 'Exporting…' : 'Export Per-Cell CSV')}</button>
      <button type="button" className="lab-row-link" onClick={toggleHistory}>{tr(showHistory ? 'Hide Previous Reports' : 'View Previous Reports')}</button>
    </div>
    {statusMsg && <p className="lab-muted" role="status" style={{ marginTop: '6px' }}>{tr(statusMsg)}</p>}
    {showHistory && <div style={{ marginTop: '10px' }}>
      <p className="lab-muted"><strong>{tr('Saved report history')} ({historyRows.length})</strong></p>
      {!historyRows.length ? <p className="lab-muted">{tr('No reports generated yet.')}</p> : historyRows.slice(0, 8).map(r => (
        <p key={r.report_id} className="lab-muted" style={{ margin: '4px 0', wordBreak: 'break-word' }}>
          <strong>{r.filename}</strong> ({r.report_type}) · {r.image_name} · <code>{r.analysis_id.slice(0, 8)}</code> · {r.model_version} · <a href={`${apiUrl(r.download_url)}${token ? `?token=${encodeURIComponent(token)}` : ''}`} target="_blank" rel="noreferrer" download={r.filename}>{tr('Download')}</a>
        </p>
      ))}
    </div>}
  </div>;
}

function AnalysisSummary({ analysis, sample, previewSrc = '' }) {
  const { tr } = useI18n();
  if (analysis.demo) return <><Status tone="neutral">{tr('No inference')}</Status><p className="lab-muted">{tr('No model inference was run for this synthetic sample.')}</p></>;
  const rawCounts = analysis.cnn_provisional_morphology_counts || analysis.morphology_counts || {};
  const finalResult = ['INCONCLUSIVE', 'POSITIVE', 'NEGATIVE', 'ANALYSIS_FAILED'].includes(analysis.final_result)
    ? analysis.final_result
    : 'INCONCLUSIVE';
  const counts = finalResult === 'NEGATIVE' && (rawCounts.Elongated ?? 0) > 0
    ? { ...rawCounts, Elongated: 0, Other: (rawCounts.Other ?? 0) + (rawCounts.Elongated ?? 0) }
    : rawCounts;
  const hasFinal = ['POSITIVE', 'NEGATIVE'].includes(finalResult);
  const decisionSource = analysis.decision_policy?.source || 'cell_morphology';
  const imageResult = ['Positive', 'Negative'].includes(analysis.image_cnn_prediction?.prediction)
    ? analysis.image_cnn_prediction.prediction
    : null;
  const screenText = hasFinal
    ? finalResult
    : (imageResult || (finalResult === 'INCONCLUSIVE' ? 'Inconclusive' : (analysis.screening_result || finalResult)));
  const screenLabel = hasFinal ? 'Screening Result' : (imageResult ? 'Whole-image CNN result' : 'Analysis result');
  const resultTone = /^positive/i.test(screenText) ? 'positive' : /^negative/i.test(screenText) ? 'negative' : 'other';
  const showDoctorConsult = finalResult === 'POSITIVE' || (!hasFinal && (resultTone === 'positive' || (counts.Elongated ?? 0) > 0));
  const showWholeImageScore = Boolean(analysis.image_cnn_prediction);
  const wholeProb = analysis.image_cnn_prediction?.positive_probability;
  const wholeThr = analysis.image_cnn_prediction?.positive_threshold;
  const isBorderlinePositive = finalResult === 'POSITIVE' && Number.isFinite(wholeProb) && wholeProb < 0.25;
  const hasNegativeCellMismatch = finalResult === 'NEGATIVE' && (counts.Elongated ?? 0) > 0;
  return <>
    <Status tone="ready">{tr('Experimental research model output')}</Status>
    <div className={`lab-result-box ${resultTone}`} role="status">
      {tr(screenLabel)}: {tr(screenText)}
      {analysis.screening_result && <span style={{ fontWeight: 500 }}> · {tr(analysis.screening_result)}</span>}
    </div>
    {showDoctorConsult && (
      <div className="lab-result-box positive" role="alert" style={{ marginTop: 0 }}>
        {tr('Doctor consultation required: If sickle cell features are detected or suspected, the patient must seek a qualified doctor’s consultation promptly for confirmatory testing (such as Hb electrophoresis / HPLC) and medical care.')}
      </div>
    )}
    {(isBorderlinePositive || hasNegativeCellMismatch) && (
      <div className="lab-warning" role="note" style={{ marginTop: 0 }}>
        {isBorderlinePositive
          ? tr('Borderline whole-image CNN score (between 15% and 25%). Manual smear review is strongly recommended before follow-up.')
          : tr('Note: The whole-image CNN scored this smear Negative (below the 15% threshold). Per-cell morphology predictions are unverified provisional flags and can trigger false elongated crops on normal smears.')}
      </div>
    )}
    {showWholeImageScore && <div className="lab-quality">
      <p className="lab-muted" style={{ marginBottom: 0 }}>
        {tr('Whole-image CNN score')}: {(wholeProb * 100).toFixed(1)}% ({tr(imageResult || 'Unavailable')}) · {tr('Calibrated positive threshold')}: {(wholeThr * 100).toFixed(0)}%
        {decisionSource === 'whole_image_cnn_fallback' ? ` · ${tr('Fallback mode (no classified RBC crops)')}` : ''}
        {' · '}{tr('CNN research output only; not a confirmed diagnosis.')}
      </p>
    </div>}
    <p className="lab-muted">{tr(analysis.warning || 'Experimental predictions. Candidate counts and morphology labels are not verified. Expert review is required.')}</p>
    <CandidateResultImage analysis={analysis} previewSrc={previewSrc} />
    <div className="lab-findings">
      <div><span>{tr('Detected candidates')}</span><strong>{analysis.detected_candidates}</strong></div>
      <div><span>{tr('Classified candidates')}</span><strong>{analysis.classified_candidates}</strong></div>
      <div><span>{tr('Unclassified candidates')}</span><strong>{analysis.unclassified_candidates}</strong></div>
      <div><span>{tr('CNN Circular candidates (provisional)')}</span><strong>{counts.Circular ?? 0}</strong></div>
      <div><span>{tr('CNN Elongated candidates (provisional)')}</span><strong>{counts.Elongated ?? 0}</strong></div>
      <div><span>{tr('CNN Other candidates (provisional)')}</span><strong>{counts.Other ?? 0}</strong></div>
    </div>
    {analysis.detected_candidates === 0 && <p className="lab-muted">{tr('No RBC candidates were detected in this image.')}</p>}
    <p className="lab-muted">{tr('Image')}: {analysis.image} · {tr('Processing time')}: {analysis.processing_time_ms} ms</p>
    {analysis.analysis_id && <p className="lab-muted">{tr('Analysis ID')}: <code>{analysis.analysis_id}</code></p>}
    <ExplainabilitySection explainability={analysis.explainability} />
    <ReportControls analysis={analysis} sample={sample} />
  </>;
}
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
  const { session } = useAuth();
  const token = session?.token || '';
  const { samples, register, update } = useLab();
  const [patientId, setPatientId] = useState(records[0]?.id || '');
  const [sampleId, setSampleId] = useState(`LAB-${2401 + samples.length}`);
  const [collectionDate, setCollectionDate] = useState(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  const [status, setStatus] = useState('Received');
  const [message, setMessage] = useState('');
  const [incoming, setIncoming] = useState([]);
  const [custodyMsg, setCustodyMsg] = useState('');
  const [rejectReasons, setRejectReasons] = useState({});
  async function loadIncoming() {
    if (!token) return;
    try {
      const { response, data } = await fetchJsonWithTimeout('/api/v1/lab/incoming-samples', { headers: { Authorization: `Bearer ${token}` } }, 10000);
      if (response.ok) setIncoming(data.samples || []);
    } catch {}
  }
  useEffect(() => { loadIncoming(); }, [token]);
  async function handleCustodyAction(sid, action, payload = {}) {
    if (!token) return;
    setCustodyMsg('');
    try {
      const { response, data } = await fetchJsonWithTimeout(`/api/v1/lab/samples/${encodeURIComponent(sid)}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      }, 10000);
      if (!response.ok) throw new Error(data.detail || `Action failed (HTTP ${response.status}).`);
      setCustodyMsg(`Sample ${sid} updated to ${data.status || action}.`);
      await loadIncoming();
    } catch (err) {
      setCustodyMsg(err.message || 'Could not update custody status.');
    }
  }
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
  return <div className="lab-page"><PageHeader eyebrow="SAMPLE INTAKE" title="Blood samples" description="Review illustrative ASHA referrals and register a sample for processing." /><DemoNote /><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('ASHA referrals received')}</h2><p>{tr('Illustrative referrals only; no live ASHA handoff is connected.')}</p></div><Status tone="ready">{referrals.length} {tr('sample referrals')}</Status></div><SampleTable samples={referrals} action />{!referrals.length && <p className="lab-empty">{tr('No sample referrals received.')}</p>}</section><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('Register blood sample')}</h2><p>{tr('Use a synthetic patient ID. Do not enter real identifying information.')}</p></div></div><form onSubmit={submit} className="lab-form"><label>{tr('Patient ID')}<select value={patientId} onChange={event => setPatientId(event.target.value)} required>{records.map(patient => <option key={patient.id} value={patient.id}>{patient.id}</option>)}</select></label><label>{tr('Sample ID')}<input value={sampleId} onChange={event => setSampleId(event.target.value)} maxLength={24} required /></label><label>{tr('Collection date')}<input type="date" value={collectionDate} max={today} onChange={event => setCollectionDate(event.target.value)} required /></label><label>{tr('Sample status')}<select value={status} onChange={event => setStatus(event.target.value)}><option value="Received">{tr('Received')}</option><option value="Awaiting collection">{tr('Awaiting collection')}</option></select></label><div className="lab-form-actions"><button className="lab-primary" type="submit"><Plus size={17} aria-hidden="true" />{tr('Register sample')}</button><span role="status">{tr(message)}</span></div></form></section><section className="lab-card"><div className="lab-section-heading"><div><h2>{tr('All blood samples')}</h2><p>{tr('Sample status and processing progress are tracked separately.')}</p></div></div><SampleTable samples={samples} action onReceive={id => { update(id, { status: 'Received' }); setMessage('Sample marked received for this demonstration session.'); }} /></section>{token && <section className="lab-custody-panel" aria-label={tr('Transferred collector samples')}><div className="lab-section-heading"><div><h2>{tr('Transferred Samples (Chain of Custody)')}</h2><p>{tr('Acknowledge receipt, accept or reject, and begin laboratory processing for samples transferred by Sample Collectors.')}</p></div><Status tone="ready">{incoming.length} {tr('transferred')}</Status></div>{custodyMsg && <p className="lab-inline-message" role="status">{custodyMsg}</p>}{incoming.length === 0 ? <p className="lab-empty">{tr('No collector-transferred samples currently in queue.')}</p> : <div className="lab-table-wrap"><table className="lab-table"><thead><tr><th>{tr('Sample ID')}</th><th>{tr('Patient ID')}</th><th>{tr('Collector')}</th><th>{tr('Condition')}</th><th>{tr('Status')}</th><th>{tr('Action')}</th></tr></thead><tbody>{incoming.map(item => <tr key={item.sample_id}><td><strong>{item.sample_id}</strong><br/><small>{item.qr_token}</small></td><td>{item.patient_id}</td><td>{item.collector_name} ({item.collector_staff_id})</td><td>{item.sample_condition}</td><td><Status tone={item.sample_status === 'REJECTED_BY_LAB' ? 'positive' : item.sample_status === 'ACCEPTED_BY_LAB' || item.sample_status === 'IN_PROCESSING' ? 'negative' : 'ready'}>{item.sample_status}</Status></td><td><div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>{item.sample_status === 'TRANSFERRED' && <button type="button" className="lab-primary" onClick={() => handleCustodyAction(item.sample_id, 'acknowledge-receipt', { notes: 'Sample intact on receipt' })}>{tr('Acknowledge receipt')}</button>}{item.sample_status === 'RECEIVED_BY_LAB' && <><button type="button" className="lab-primary" onClick={() => handleCustodyAction(item.sample_id, 'decision', { decision: 'ACCEPT', reason: 'Accepted for smear preparation' })}>{tr('Accept')}</button><input type="text" placeholder={tr('Rejection reason')} value={rejectReasons[item.sample_id] || ''} onChange={e => setRejectReasons(r => ({ ...r, [item.sample_id]: e.target.value }))} style={{ padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '.76rem' }} /><button type="button" className="lab-row-link" style={{ color: '#dc2626' }} onClick={() => handleCustodyAction(item.sample_id, 'decision', { decision: 'REJECT', reason: rejectReasons[item.sample_id] || 'Hemolyzed or inadequate sample condition' })}>{tr('Reject')}</button></>}{item.sample_status === 'ACCEPTED_BY_LAB' && <button type="button" className="lab-primary" onClick={() => handleCustodyAction(item.sample_id, 'start-processing')}>{tr('Begin processing')}</button>}{item.sample_status === 'IN_PROCESSING' && <Link className="lab-row-link" to={`/analysis?sample=${encodeURIComponent(item.sample_id)}`}>{tr('Open in AI Analysis')}<ArrowRight size={15} /></Link>}</div></td></tr>)}</tbody></table></div>}</section>}</div>;
}

function Analysis() {
  const { tr } = useI18n();
  const { session, refreshBackendSession } = useAuth();
  const token = session?.token || '';
  const { samples, update } = useLab();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('sample') || samples[0]?.sampleId;
  const sample = samples.find(item => item.sampleId === selectedId) || samples[0];
  const [previews, setPreviews] = useState([]);
  const [message, setMessage] = useState('');
  const [analysisError, setAnalysisError] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [backendStatus, setBackendStatus] = useState(null);
  const [running, setRunning] = useState(false);
  const [inputMode, setInputMode] = useState('upload');
  const imageJob = useRef(0);
  const analysisJob = useRef(0);
  const inFlightRef = useRef(false);
  useEffect(() => {
    imageJob.current += 1;
    analysisJob.current += 1;
    inFlightRef.current = false;
    setRunning(false);
    setPreviews([]);
    setMessage('');
    setAnalysisError('');
    setCanRetry(false);
  }, [selectedId]);
  useEffect(() => () => { imageJob.current += 1; analysisJob.current += 1; inFlightRef.current = false; }, []);
  async function chooseImages(fileList) {
    const job = ++imageJob.current;
    analysisJob.current += 1;
    inFlightRef.current = false;
    setRunning(false);
    const files = Array.from(fileList || []);
    setMessage('');
    setAnalysisError('');
    setCanRetry(false);
    setPreviews([]);
    if (sample) update(sample.sampleId, { analysis: null });
    if (!files.length) return;
    const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/bmp', 'image/x-ms-bmp', 'image/tiff', 'image/gif']);
    const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp|bmp|tiff?|gif)$/i;
    const valid = files.filter(file => (ALLOWED_IMAGE_TYPES.has((file.type || '').toLowerCase()) || ALLOWED_IMAGE_EXT.test(file.name || '')) && file.size <= 10 * 1024 * 1024);
    if (!valid.length) { setAnalysisError('Choose JPEG, PNG, WebP, BMP, TIFF, or GIF blood smear images (or paste a screenshot) smaller than 10 MB.'); return; }
    try {
      const loaded = await Promise.all(valid.map(file => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const image = new Image();
          image.onload = () => resolve({ src: reader.result, width: image.naturalWidth, height: image.naturalHeight, file });
          image.onerror = () => reject(new Error(`Could not open ${file.name}`));
          image.src = reader.result;
        };
        reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
        reader.readAsDataURL(file);
      })));
      if (job === imageJob.current) {
        setPreviews(loaded);
        if (sample) update(sample.sampleId, { analysis: null });
        if (valid.length < files.length) setMessage('Some files were skipped (only JPEG, PNG, WebP, BMP, TIFF, or GIF images under 10 MB are supported).');
      }
    } catch (error) {
      if (job === imageJob.current) setAnalysisError(error.message || 'The sample image could not be opened.');
    }
  }
  const preview = previews[0] || null;
  const quality = !preview ? 'Upload an image to check technical quality.' : preview.width >= 640 && preview.height >= 480 ? 'Meets preview resolution guide' : 'Below preview resolution guide';
  const backendReady = !backendStatus?.checked || (backendStatus.backendOnline && backendStatus.modelsReady);
  const canRun = sample?.status === 'Received' && previews.length > 0 && !sample.submitted && backendReady;
  function handleCameraConfirm(captured) {
    analysisJob.current += 1;
    inFlightRef.current = false;
    setRunning(false);
    setAnalysisError('');
    setCanRetry(false);
    setMessage('Captured image passed quality checks and is ready for analysis.');
    setPreviews([{ src: captured.src, width: captured.width, height: captured.height, file: captured.file }]);
    if (sample) update(sample.sampleId, { analysis: null });
    setInputMode('upload');
  }
  async function run() {
    if (!canRun || inFlightRef.current) return;
    inFlightRef.current = true;
    const requestId = ++analysisJob.current;
    setRunning(true);
    setMessage('');
    setAnalysisError('');
    setCanRetry(false);
    try {
      let accessToken = token || (typeof refreshBackendSession === 'function' ? await refreshBackendSession() : null);
      if (!accessToken) throw new Error('Could not verify your login session with the research API. Please sign out, sign in again, and retry.');
      const submitAnalysis = async (path, formBuilder) => {
        let response = await fetchWithTimeout(path, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: formBuilder() }, 120000);
        if (response.status === 401 && typeof refreshBackendSession === 'function') {
          accessToken = await refreshBackendSession();
          if (accessToken) response = await fetchWithTimeout(path, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: formBuilder() }, 120000);
        } else if (response.status === 502 || response.status === 503) {
          await new Promise(resolve => setTimeout(resolve, 2000));
          response = await fetchWithTimeout(path, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: formBuilder() }, 120000);
        }
        return response;
      };
      const buildSingleForm = () => {
        const f = new FormData();
        f.append('file', previews[0].file, previews[0].file.name);
        if (sample?.patientId) f.append('patient_id', sample.patientId);
        if (sample?.sampleId) f.append('sample_id', sample.sampleId);
        return f;
      };
      const buildBatchForm = () => {
        const f = new FormData();
        previews.forEach(item => f.append('files', item.file, item.file.name));
        if (sample?.patientId) f.append('patient_id', sample.patientId);
        if (sample?.sampleId) f.append('sample_id', sample.sampleId);
        return f;
      };
      let newResults = [];
      let batch = null;
      if (previews.length === 1) {
        const response = await submitAnalysis('/api/v1/analyze-smear', buildSingleForm);
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401) throw new Error('Your session expired (the backend restarted). Please sign out and sign in again.');
          if (response.status === 502 || response.status === 503) {
            setCanRetry(true);
            throw new Error(result.detail || 'The AI server or model is currently unavailable. Retry in a few seconds.');
          }
          throw new Error(result.detail || `Research inference failed (HTTP ${response.status}). Try again.`);
        }
        if (!hasIntegrityFields(result)) throw new Error('The backend returned an incomplete or invalid model result.');
        if (result.research_only !== true || result.clinical_diagnosis !== false || result.expert_review_required !== true || !Number.isFinite(result.detected_candidates)) {
          throw new Error('The AI backend returned an invalid research result.');
        }
        newResults = [{ ...result, quality, demo: false }];
      } else {
        const response = await submitAnalysis('/api/v1/analyze-smears', buildBatchForm);
        batch = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401) throw new Error('Your session expired (the backend restarted). Please sign out and sign in again.');
          if (response.status === 502 || response.status === 503) {
            setCanRetry(true);
            throw new Error(batch.detail || 'The AI server or model is currently unavailable. Retry in a few seconds.');
          }
          throw new Error(batch.detail || `Batch research inference failed (HTTP ${response.status}). Try again.`);
        }
        if (!Array.isArray(batch.results) || batch.results.some(result => !hasIntegrityFields(result))) {
          throw new Error('The backend returned incomplete or invalid model results.');
        }
        newResults = (batch.results || []).map(result => ({ ...result, quality, demo: false }));
        if (!newResults.length) throw new Error(batch.errors?.[0]?.detail || 'No uploaded images were valid blood smear microscopy images.');
      }
      if (requestId !== analysisJob.current) return;
      const prevHistory = Array.isArray(sample.analysisHistory) ? sample.analysisHistory : [];
      update(sample.sampleId, { analysis: newResults[0], analysisHistory: [...newResults, ...prevHistory] });
      const skippedMsg = Array.isArray(batch?.errors) && batch.errors.length ? ` (${batch.errors.length} non-smear or invalid image${batch.errors.length === 1 ? '' : 's'} rejected.)` : '';
      setMessage(`Analysis completed for ${newResults.length} image${newResults.length === 1 ? '' : 's'}. Results are experimental and require expert review.${skippedMsg}`);
    } catch (error) {
      if (requestId !== analysisJob.current) return;
      if (isAbortOrTimeoutError(error)) {
        setCanRetry(true);
        setAnalysisError('The AI screening request timed out. Check backend load and click Retry.');
      } else if (error instanceof TypeError) {
        setCanRetry(true);
        setAnalysisError('The research AI backend could not be reached. Verify the backend is running and click Retry.');
      } else {
        setAnalysisError(error.message || 'Research inference failed.');
      }
    } finally {
      if (requestId === analysisJob.current) {
        inFlightRef.current = false;
        setRunning(false);
      }
    }
  }
  function handlePaste(event) {
    const items = Array.from(event.clipboardData?.items || []);
    const pasted = items
      .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item, idx) => {
        const raw = item.getAsFile();
        if (!raw) return null;
        if (raw.name) return raw;
        const ext = (raw.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
        return new File([raw], `screenshot-${Date.now()}-${idx}.${ext}`, { type: raw.type });
      })
      .filter(Boolean);
    if (pasted.length) {
      event.preventDefault();
      chooseImages(pasted);
    }
  }
  const history = Array.isArray(sample?.analysisHistory) ? sample.analysisHistory : [];
  const activeAnalysis = sample?.analysis && !sample.analysis.demo ? sample.analysis : null;
  const unavailableMsg = backendStatus?.checked && !backendReady ? getBackendUnavailableMessage(backendStatus) : '';
  return <div className="lab-page" onPaste={handlePaste}><PageHeader eyebrow="IMAGE REVIEW" title="AI analysis" description="Run experimental research analysis on uploaded blood smear images."><Link className="lab-row-link" to="/history">{tr('Analysis History & Review')}<ArrowRight size={16} aria-hidden="true" /></Link><Link className="lab-row-link" to="/analytics">{tr('Research Analytics')}<ArrowRight size={16} aria-hidden="true" /></Link></PageHeader><BackendStatusBanner onStatusChange={setBackendStatus} /><div className="lab-two-col"><section className="lab-card"><h2>{tr('Select sample')}</h2><label className="lab-field">{tr('Sample ID')}<select value={sample?.sampleId || ''} onChange={event => setParams({ sample: event.target.value })}>{samples.map(item => <option key={item.sampleId} value={item.sampleId}>{item.sampleId} · {item.patientId}</option>)}</select></label><div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}><button type="button" className={inputMode === 'upload' ? 'lab-primary' : 'lab-row-link'} onClick={() => setInputMode('upload')}><UploadCloud size={16} />{tr('Upload Image')}</button><button type="button" className={inputMode === 'camera' ? 'lab-primary' : 'lab-row-link'} onClick={() => setInputMode('camera')}><Camera size={16} />{tr('Open Camera')}</button></div>{inputMode === 'camera' ? <CameraCapture onConfirm={handleCameraConfirm} onClose={() => setInputMode('upload')} /> : <label className="lab-upload"><UploadCloud size={26} aria-hidden="true" /><strong>{tr('Upload blood smear images')}</strong><span>{tr('JPEG, PNG, WebP, BMP, TIFF, GIF or paste screenshot (Ctrl+V) · up to 10 MB each')}</span><input type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/tiff,image/gif,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif" multiple aria-label={tr('Upload blood smear image')} onChange={event => { chooseImages(event.target.files); event.target.value = ''; }} /></label>}<div className={`lab-preview${running ? ' is-scanning' : ''}`} aria-label={tr('Microscopic image preview')}>{preview ? <img src={preview.src} alt={tr('Uploaded sample smear preview')} /> : <div><Microscope size={34} aria-hidden="true" /><span>{tr('Microscopic image preview')}</span></div>}{running && <><div className="lab-laser-beam" aria-hidden="true" /><span className="lab-laser-badge">{tr('Scanning blood smear…')}</span></>}</div>{activeAnalysis && <p className="lab-muted">{tr('Individual RBC bounding boxes are experimental localization outputs separated from morphology classification and require expert review.')}</p>}<div className="lab-quality"><h3>{tr('Image quality assessment')}</h3><p>{tr(quality)}{preview && <span> · {preview.width} × {preview.height} px</span>}{previews.length > 1 && <span> · {previews.length} {tr('images selected')}</span>}</p><small>{tr('Technical resolution check only; blur, staining and clinical quality are not assessed.')}</small></div><div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}><button type="button" className="lab-primary" onClick={run} disabled={!canRun || running}><Microscope size={17} aria-hidden="true" />{tr(running ? 'Running research analysis…' : 'Run research analysis')}</button>{canRetry && !running && <button type="button" className="lab-row-link" onClick={run} disabled={!canRun}>{tr('Retry analysis')}</button>}</div>{sample?.submitted && <p className="lab-muted" role="note" style={{ marginTop: '8px' }}>{tr('This sample has already been submitted to a doctor. Select an unsubmitted sample (e.g. LAB-2401) to run research analysis.')}</p>}{unavailableMsg && <p className="lab-warning" role="alert" style={{ marginTop: '8px' }}>{unavailableMsg}</p>}{analysisError && <p className="lab-warning" role="alert" style={{ marginTop: '8px' }}>{tr(analysisError)}</p>}<p className="lab-inline-message" role="status">{tr(message)}</p></section><section className="lab-card"><h2>{tr('Research model findings')}</h2>{sample?.analysis ? <><AnalysisSummary analysis={sample.analysis} sample={sample} previewSrc={preview?.src || ''} /><div className="lab-warning">{tr('Research use only. Not a confirmed medical diagnosis. A qualified expert must review these results.')}</div>{history.length > 1 && <div className="lab-quality"><h3>{tr('Analysis history')} ({history.length})</h3>{history.map(item => <p key={item.analysis_id || item.image}><strong>{item.image}</strong> · {item.detected_candidates} {tr('detected')}, {item.classified_candidates} {tr('classified')} (Normal:{item.morphology_counts?.Circular ?? 0} / CNN elongated candidate:{item.final_result === 'NEGATIVE' ? 0 : (item.morphology_counts?.Elongated ?? 0)} / Abnormal:{item.final_result === 'NEGATIVE' ? (item.morphology_counts?.Other ?? 0) + (item.morphology_counts?.Elongated ?? 0) : (item.morphology_counts?.Other ?? 0)}) · <code>{(item.analysis_id || '').slice(0, 8)}</code></p>)}</div>}</> : <p className="lab-empty">{tr('No research analysis has been run for this sample.')}</p>}</section></div></div>;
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
  return <div className="lab-page"><PageHeader eyebrow="LABORATORY RECORD" title="Lab results" description="Record technician observations and supplied haemoglobin test results." /><DemoNote /><div className="lab-two-col"><section className="lab-card"><h2>{tr('Laboratory result')}</h2><p className="lab-muted">{tr('Enter values from a supplied test record. This app does not verify or diagnose from these entries.')}</p><p className="lab-muted">{tr('CBC alone does not confirm sickle cell status. A qualified clinician interprets haemoglobin testing.')}</p><label className="lab-field">{tr('Sample ID')}<select value={sample?.sampleId || ''} onChange={event => setParams({ sample: event.target.value })}>{samples.map(item => <option key={item.sampleId} value={item.sampleId}>{item.sampleId} · {item.patientId}</option>)}</select></label><form className="lab-form single" onSubmit={submit}><label>{tr('Laboratory test')}<select value={test} onChange={event => setTest(event.target.value)} disabled={locked}><option value="HPLC">HPLC</option><option value="Haemoglobin electrophoresis">{tr('Haemoglobin electrophoresis')}</option><option value="Complete blood count">{tr('Complete blood count (supporting test)')}</option></select></label><label>{tr('Test date')}<input type="date" value={testDate} max={today} onChange={event => setTestDate(event.target.value)} disabled={locked} required /></label><label>{tr('Reported result or values')}<textarea value={values} onChange={event => setValues(event.target.value)} maxLength={300} rows={3} disabled={locked} required placeholder={tr('Enter values from the sample test record')} /></label><label>{tr('Laboratory observations')}<textarea value={observations} onChange={event => setObservations(event.target.value)} maxLength={300} rows={3} disabled={locked} placeholder={tr('Optional technical observations')} /></label><div className="lab-form-actions"><button className="lab-primary" type="submit" disabled={locked}>{tr('Save laboratory result')}</button><span role="status">{tr(message)}</span></div></form>{sample?.submitted && <p className="lab-muted">{tr('This demonstration report was submitted and is locked in this session.')}</p>}{sample?.status === 'Awaiting collection' && <p className="lab-muted">{tr('Mark the sample received before recording laboratory results.')}</p>}</section><section className="lab-card"><h2>{tr('Research model analysis')}</h2><p className="lab-muted">{tr('Research analysis is separate from the technician-entered laboratory result.')}</p>{sample?.analysis ? <><AnalysisSummary analysis={sample.analysis} sample={sample}/><div className="lab-warning">{tr('Research use only. Not a confirmed medical diagnosis. A qualified expert must review these results.')}</div></> : <p className="lab-empty">{tr('No research analysis has been run for this sample.')}</p>}</section></div></div>;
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
