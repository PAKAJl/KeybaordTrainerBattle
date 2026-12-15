// Application version badge: fetches /api/version and fills every
// [data-app-version] element. Pure formatting helper is covered by unit tests.

export function formatVersion(info) {
  if (!info || !info.version) return '—';
  const commit = info.commit ? ` (${String(info.commit)})` : '';
  return `v${info.version}${commit}`;
}

export async function initVersionBadge({ fetchImpl = globalThis.fetch, doc = globalThis.document } = {}) {
  const els = doc ? [...doc.querySelectorAll('[data-app-version]')] : [];
  if (!els.length || typeof fetchImpl !== 'function') return null;
  try {
    const res = await fetchImpl('/api/version');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const text = formatVersion(info);
    for (const el of els) el.textContent = text;
    return info;
  } catch {
    return null;
  }
}
