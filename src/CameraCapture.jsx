import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useI18n } from './i18n';

export function assessCanvasQuality(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const issues = [];
  if (w < 320 || h < 240) {
    issues.push('Low Resolution (minimum 320×240 required)');
  }

  // Downsample to 224x224 for fast blur/brightness/focus evaluation
  const size = 224;
  const probe = document.createElement('canvas');
  probe.width = size;
  probe.height = size;
  const pctx = probe.getContext('2d');
  pctx.drawImage(canvas, 0, 0, size, size);
  const { data } = pctx.getImageData(0, 0, size, size);

  const gray = new Float32Array(size * size);
  let sumBright = 0;
  for (let i = 0, j = 0; i < data.length; i += 4, j += 1) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[j] = lum;
    sumBright += lum;
  }
  const brightness = sumBright / gray.length;

  // 4-neighbor Laplacian variance for focus/blur check
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const idx = y * size + x;
      const lap = gray[idx - 1] + gray[idx + 1] + gray[idx - size] + gray[idx + size] - 4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count += 1;
    }
  }
  const meanLap = lapSum / count;
  const sharpness = lapSqSum / count - meanLap * meanLap;

  if (brightness < 55) issues.push('Too Dark (increase illumination)');
  if (brightness > 235) issues.push('Overexposed (reduce illumination)');
  if (sharpness < 12) issues.push('Blurred / Out of Focus (refocus microscope or camera)');

  return {
    passed: issues.length === 0,
    issues,
    width: w,
    height: h,
    brightness: Math.round(brightness * 10) / 10,
    sharpness: Math.round(sharpness * 10) / 10,
  };
}

export default function CameraCapture({ onConfirm, onClose }) {
  const { tr } = useI18n();
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [devices, setDevices] = useState([]);
  const [deviceIdx, setDeviceIdx] = useState(0);
  const [facingMode, setFacingMode] = useState('environment');
  const [camError, setCamError] = useState('');
  const [starting, setStarting] = useState(true);
  const [captured, setCaptured] = useState(null);

  function stopStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  async function startCamera(targetDeviceId = null, targetFacing = facingMode) {
    stopStream();
    setCamError('');
    setStarting(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera API is unavailable in this browser or context (HTTPS or localhost required).');
      setStarting(false);
      return;
    }

    const constraints = targetDeviceId
      ? { video: { deviceId: { exact: targetDeviceId }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false }
      : { video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false };

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      if (navigator.mediaDevices.enumerateDevices) {
        const all = await navigator.mediaDevices.enumerateDevices();
        setDevices(all.filter(d => d.kind === 'videoinput'));
      }
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setCamError('Camera permission denied. Please allow camera access in your browser settings and try again.');
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setCamError('No webcam or compatible USB microscope camera was detected.');
      } else {
        setCamError(err?.message || 'Unable to start camera preview.');
      }
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => {
    startCamera(null, 'environment');
    return () => stopStream();
  }, []);

  function captureFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const quality = assessCanvasQuality(canvas);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setCaptured({ canvas, dataUrl, quality });
  }

  function retake() {
    setCaptured(null);
    if (!streamRef.current) {
      const devId = devices[deviceIdx]?.deviceId || null;
      startCamera(devId, facingMode);
    }
  }

  function switchCamera() {
    setCaptured(null);
    if (devices.length > 1) {
      const nextIdx = (deviceIdx + 1) % devices.length;
      setDeviceIdx(nextIdx);
      startCamera(devices[nextIdx].deviceId, facingMode);
    } else {
      const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
      setFacingMode(nextFacing);
      startCamera(null, nextFacing);
    }
  }

  function confirmCapture() {
    if (!captured || !captured.quality.passed) return;
    captured.canvas.toBlob(
      blob => {
        if (!blob) return;
        const filename = `camera_smear_${Date.now()}.jpg`;
        const file = new File([blob], filename, { type: 'image/jpeg' });
        stopStream();
        onConfirm({
          src: captured.dataUrl,
          width: captured.quality.width,
          height: captured.quality.height,
          file,
          quality: captured.quality,
        });
      },
      'image/jpeg',
      0.92,
    );
  }

  return (
    <div className="lab-quality" style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '12px', marginBottom: '12px', background: '#f8fafc' }} aria-label={tr('Camera capture')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
        <h3 style={{ margin: 0 }}>{tr('Live Camera / Microscope Capture')}</h3>
        <button type="button" className="lab-row-link" onClick={() => { stopStream(); onClose(); }}>
          <X size={15} />{tr('Close Camera')}
        </button>
      </div>

      {camError ? (
        <div className="lab-warning" role="alert">
          {tr(camError)}
          <div style={{ marginTop: '8px' }}>
            <button type="button" className="lab-row-link" onClick={() => startCamera(null, facingMode)}>
              <RefreshCw size={14} />{tr('Retry Camera')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="lab-preview" style={{ background: '#040c18', display: captured ? 'none' : 'block' }}>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{ width: '100%', height: 'auto', maxHeight: '420px', objectFit: 'contain', display: 'block' }}
            />
          </div>
          {!captured ? (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
              <button type="button" className="lab-primary" disabled={starting} onClick={captureFrame}>
                <Camera size={16} />{tr(starting ? 'Starting camera…' : 'Capture Image')}
              </button>
              <button type="button" className="lab-row-link" onClick={switchCamera}>
                <RefreshCw size={15} />{tr(devices.length > 1 ? `Switch Camera (${deviceIdx + 1}/${devices.length})` : 'Switch Camera')}
              </button>
            </div>
          ) : (
            <>
              <div className="lab-preview">
                <img src={captured.dataUrl} alt={tr('Captured blood smear preview')} />
              </div>
          <div style={{ marginTop: '8px' }}>
            {captured.quality.passed ? (
              <p className="lab-muted" style={{ color: '#15803d', fontWeight: 600 }}>
                <CheckCircle2 size={15} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                {tr('Quality Passed')} · {captured.quality.width}×{captured.quality.height} px · Brightness {captured.quality.brightness} · Focus {captured.quality.sharpness}
              </p>
            ) : (
              <div className="lab-warning" role="alert">
                <strong>{tr('Captured image unsuitable for classification:')}</strong> {captured.quality.issues.map(tr).join(', ')}. {tr('Please retake a clearer image.')}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
            <button type="button" className="lab-row-link" onClick={retake}>
              <RotateCcw size={15} />{tr('Retake')}
            </button>
            <button type="button" className="lab-primary" disabled={!captured.quality.passed} onClick={confirmCapture}>
              <CheckCircle2 size={16} />{tr('Confirm & Use Image')}
            </button>
          </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

