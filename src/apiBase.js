const configuredBase = (
  import.meta.env.VITE_MANYAM_AI_API_URL ||
  import.meta.env.VITE_AI_API_URL ||
  ''
).trim();

// Empty base routes through the Vite dev proxy (vite.config.js), Node preview
// proxy (server/proxy.mjs), or unified FastAPI static server on the same origin.
export const API_BASE = configuredBase.replace(/\/$/, '');

export function apiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export async function fetchWithTimeout(path, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs);
  try {
    return await fetch(apiUrl(path), { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchJsonWithTimeout(path, options = {}, timeoutMs = 15000) {
  const response = await fetchWithTimeout(path, options, timeoutMs);
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

export function isAbortOrTimeoutError(error) {
  return error?.name === 'AbortError' || error?.name === 'TimeoutError';
}

export async function checkBackendStatus(timeoutMs = 7000) {
  const started = performance.now();
  try {
    const { response: healthResp, data: health } = await fetchJsonWithTimeout('/health', { cache: 'no-store' }, timeoutMs);
    const latencyMs = Math.round(performance.now() - started);

    if (!healthResp.ok) {
      return {
        checked: true,
        backendOnline: healthResp.status !== 502 && healthResp.status !== 503,
        modelsReady: false,
        modelState: healthResp.status === 503 ? 'unavailable' : 'error',
        modelsLoaded: 0,
        expectedModels: 4,
        runtime: null,
        error: health?.detail || `Backend health check failed (HTTP ${healthResp.status}).`,
        latencyMs,
      };
    }

    let modelStatus = null;
    try {
      const { response: msResp, data: msData } = await fetchJsonWithTimeout('/model-status', { cache: 'no-store' }, timeoutMs);
      if (msResp.ok && msData && typeof msData === 'object') {
        modelStatus = msData;
      }
    } catch {
      // Fall back to summary fields returned by /health.
    }

    const modelsReady = Boolean(modelStatus ? modelStatus.ready : health.models_ready);
    const modelState = modelStatus?.state || health.models_state || (modelsReady ? 'ready' : 'unavailable');
    const error = modelStatus?.error || health.models_error || null;

    return {
      checked: true,
      backendOnline: true,
      modelsReady,
      modelState,
      modelsLoaded: Number(modelStatus?.models_loaded ?? health.models_loaded ?? 0),
      expectedModels: Number(modelStatus?.expected_models ?? health.expected_models ?? 4),
      runtime: modelStatus?.runtime || health.runtime || health.backend || null,
      error,
      latencyMs,
    };
  } catch (error) {
    const isTimeout = isAbortOrTimeoutError(error);
    return {
      checked: true,
      backendOnline: false,
      modelsReady: false,
      modelState: 'disconnected',
      modelsLoaded: 0,
      expectedModels: 4,
      runtime: null,
      error: isTimeout
        ? 'Backend health check timed out. Check that the FastAPI server is running.'
        : 'Cannot reach the AI backend server. Start the backend service and retry.',
      latencyMs: null,
    };
  }
}

export function getBackendUnavailableMessage(status) {
  if (!status || !status.backendOnline) {
    return status?.error || 'Backend server is disconnected. Start the FastAPI backend and retry.';
  }
  if (!status.modelsReady) {
    if (status.modelState === 'loading' || status.modelState === 'warming_up') {
      return 'AI models are still loading. Wait a moment and retry.';
    }
    return status.error
      ? `AI model unavailable: ${status.error}`
      : 'AI models are not loaded on the backend server.';
  }
  return '';
}
