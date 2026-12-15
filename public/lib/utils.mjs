// Shared pure helpers for both interfaces.

export const LANG_LABELS = { ru: 'рус', en: 'eng' };
export const LEVEL_LABELS = { easy: 'лёгкий', medium: 'средний', hard: 'сложный' };

// Escapes a string for safe insertion into HTML.
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

// Damage value shown in battle stats ("100" or "12.5").
export function formatDmg(n) {
  const num = Number(n) || 0;
  if (Math.abs(num - Math.round(num)) < 0.05) return String(Math.round(num));
  return num.toFixed(1);
}

// HP / big numbers with Russian thousands separators.
export function formatNum(n) {
  const num = Number(n) || 0;
  if (Math.abs(num - Math.round(num)) < 0.05) return Math.round(num).toLocaleString('ru-RU');
  return num.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// Human-readable duration: "45с", "2 мин 5 с", "3 мин".
export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total < 60) return `${total}с`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${minutes} мин ${rest} с` : `${minutes} мин`;
}
