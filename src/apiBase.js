export const API_BASE = (
  import.meta.env.VITE_MANYAM_AI_API_URL ||
  import.meta.env.VITE_AI_API_URL ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')
).replace(/\/$/, '');
