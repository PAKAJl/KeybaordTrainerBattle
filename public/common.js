// Shared helpers for both interfaces (ES module).
import { escapeHtml, formatDuration, LANG_LABELS, LEVEL_LABELS } from './lib/utils.mjs';

export const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  },
  remove(key) {
    localStorage.removeItem(key);
  }
};

// `options.token` overrides the default admin token from localStorage (used by
// student requests with a student JWT). Extra options go to fetch as before.
export async function api(path, options = {}) {
  const { token: explicitToken, headers: extraHeaders, ...fetchOptions } = options;
  const headers = { 'Content-Type': 'application/json', ...(extraHeaders || {}) };
  const token = explicitToken || store.get('kt_admin_token');
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...fetchOptions, headers });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `HTTP ${res.status}`);
    err.status = res.status;
    if (data && data.code) err.code = data.code;
    if (data && data.details) err.details = data.details;
    throw err;
  }
  return data;
}

export function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export { escapeHtml, formatDuration, LANG_LABELS, LEVEL_LABELS };
