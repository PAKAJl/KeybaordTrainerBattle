// Pure helpers for text library filtering and duration estimates.

export const DEFAULT_TYPING_CPM = 120;

// Filters a list of texts by search query (title or content) and lang/level.
// `lang` and `level` equal to 'all' (or falsy) disable that filter.
export function filterTexts(texts, { search = '', lang = 'all', level = 'all' } = {}) {
  const list = Array.isArray(texts) ? texts : [];
  const query = String(search || '')
    .trim()
    .toLowerCase();
  return list.filter((item) => {
    if (!item) return false;
    if (lang && lang !== 'all' && item.lang !== lang) return false;
    if (level && level !== 'all' && item.level !== level) return false;
    if (!query) return true;
    const haystack = `${item.title || ''}\n${item.content || ''}`.toLowerCase();
    return haystack.includes(query);
  });
}

// Rough typing time in seconds at an average student speed.
export function estimateSeconds(content, cpm = DEFAULT_TYPING_CPM) {
  const length = typeof content === 'string' ? [...content].length : 0;
  const speed = Number(cpm) > 0 ? Number(cpm) : DEFAULT_TYPING_CPM;
  if (!length) return 0;
  return Math.max(1, Math.round((length / speed) * 60));
}

// Human-friendly rounded estimate: "<1 мин", "~2 мин", "~1 ч 5 мин".
export function formatEstimate(seconds) {
  const total = Number(seconds) || 0;
  if (total <= 0) return '';
  if (total < 45) return '<1 мин';
  const minutes = Math.round(total / 60);
  if (minutes < 60) return `~${Math.max(1, minutes)} мин`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `~${hours} ч ${rest} мин` : `~${hours} ч`;
}

// Number of characters in a text (code-point aware, matching the trainer).
export function countChars(content) {
  return typeof content === 'string' ? [...content].length : 0;
}
