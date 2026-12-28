import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { checkBackendStatus } from './apiBase';
import { useI18n } from './i18n';

export default function BackendStatusBanner({ onStatusChange, compact = false, pollMs = 30000 }) {
  const { tr } = useI18n();
  const [status, setStatus] = useState({
    checked: false,
    backendOnline: null,
    modelsReady: false,
    modelState: 'checking',
    modelsLoaded: 0,
    expectedModels: 4,
    runtime: null,
    error: null,
    latencyMs: null,
  });
  const [checking, setChecking] = useState(true);

  const probe = useCallback(async () => {
    setChecking(true);
    const next = await checkBackendStatus();
    setStatus(next);
    setChecking(false);
    if (onStatusChange) onStatusChange(next);
  }, [onStatusChange]);

  useEffect(() => {
    probe();
    if (!pollMs) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') probe();
    }, pollMs);
    return () => clearInterval(id);
  }, [probe, pollMs]);

  let bg = '#f1f5f9';
  let border = '#cbd5e1';
  let color = '#334155';
  let icon = <Loader2 size={14} className="st-spin" aria-hidden="true" />;
  let headline = tr('Checking backend and AI model status…');

  if (status.checked) {
    if (!status.backendOnline) {
      bg = '#fef2f2';
      border = '#fecaca';
      color = '#991b1b';
      icon = <WifiOff size={14} aria-hidden="true" />;
      headline = tr('Backend disconnected');
    } else if (status.modelsReady) {
      bg = '#f0fdf4';
      border = '#bbf7d0';
      color = '#166534';
      icon = <CheckCircle2 size={14} aria-hidden="true" />;
      headline = `${tr('Backend connected')} · ${tr('AI models ready')} (${status.modelsLoaded}/${status.expectedModels}${status.runtime ? ` · ${status.runtime}` : ''})`;
    } else if (status.modelState === 'loading' || status.modelState === 'warming_up') {
      bg = '#fffbeb';
      border = '#fde68a';
      color = '#92400e';
      icon = <Loader2 size={14} aria-hidden="true" />;
      headline = tr('Backend connected · AI models loading…');
    } else {
      bg = '#fef2f2';
      border = '#fecaca';
      color = '#991b1b';
      icon = <AlertTriangle size={14} aria-hidden="true" />;
      headline = tr('Backend connected · AI model unavailable');
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        flexWrap: 'wrap',
        padding: compact ? '6px 10px' : '8px 12px',
        marginBottom: compact ? '10px' : '14px',
        borderRadius: '8px',
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: '0.82rem',
        lineHeight: 1.35,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap', minWidth: 0 }}>
        {icon}
        <strong>{headline}</strong>
        {status.error && (
          <span style={{ opacity: 0.9, wordBreak: 'break-word' }}>— {status.error}</span>
        )}
        {status.modelsReady && status.latencyMs != null && (
          <span style={{ opacity: 0.75 }}>({status.latencyMs} ms)</span>
        )}
      </div>
      <button
        type="button"
        onClick={probe}
        disabled={checking}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '4px 9px',
          borderRadius: '6px',
          border: `1px solid ${border}`,
          background: '#fff',
          color: '#0f172a',
          fontSize: '0.78rem',
          fontWeight: 600,
          cursor: checking ? 'wait' : 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <RefreshCw size={12} aria-hidden="true" />
        {tr(checking ? 'Checking…' : 'Retry')}
      </button>
    </div>
  );
}
