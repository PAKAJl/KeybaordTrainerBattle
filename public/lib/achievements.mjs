// UI metadata for achievements. Unlock rules are evaluated on the server
// (see server/services/achievements.js); ids must match on both sides.

export const ACHIEVEMENTS = [
  { id: 'first', icon: '🔤', title: 'Первый символ', desc: 'Верный символ' },
  { id: 'typist', icon: '⌨️', title: 'Печатор', desc: '10 символов' },
  { id: 'skilled', icon: '🛠️', title: 'Умелец', desc: '100 символов' },
  { id: 'hero', icon: '🦸', title: 'Клавиатурный герой', desc: '500 символов' },
  { id: 'double', icon: '✌️', title: 'Двойное комбо', desc: 'Комбо ×2' },
  { id: 'flawless', icon: '🎯', title: 'Безошибочник', desc: 'Комбо ×10' },
  { id: 'balance', icon: '⚖️', title: 'Идеальный баланс', desc: 'Комбо ×25' },
  { id: 'the-end', icon: '🏁', title: 'Это конец?', desc: 'Допечатать текст до конца' },
  { id: 'streak3', icon: '🔥', title: 'Серия из 3 дней', desc: 'Заниматься 3 дня подряд' }
];

export const TOTAL_ACHIEVEMENTS = ACHIEVEMENTS.length;

const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

// Returns metadata for a known id, or a safe fallback for unknown/future ids.
export function achievementMeta(id) {
  return BY_ID.get(id) || { id, icon: '🏆', title: String(id), desc: '' };
}

// Sorts a list of achievement ids/objects ({ id }) into canonical display order.
export function sortAchievementIds(list) {
  const ids = (Array.isArray(list) ? list : []).map((item) =>
    typeof item === 'string' ? item : item && item.id
  );
  const order = new Map(ACHIEVEMENTS.map((a, index) => [a.id, index]));
  return ids.slice().sort((a, b) => {
    const ia = order.has(a) ? order.get(a) : Number.MAX_SAFE_INTEGER;
    const ib = order.has(b) ? order.get(b) : Number.MAX_SAFE_INTEGER;
    return ia - ib || String(a).localeCompare(String(b));
  });
}
