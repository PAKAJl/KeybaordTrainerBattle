// UI metadata for achievements. Unlock rules are evaluated on the server
// (see server/services/achievements.js); ids must match on both sides.
// `tier` communicates how hard an achievement is to earn.

export const ACHIEVEMENT_TIERS = ['bronze', 'silver', 'gold', 'platinum'];

export const TIER_LABELS = {
  bronze: 'Бронза',
  silver: 'Серебро',
  gold: 'Золото',
  platinum: 'Платина'
};

export const ACHIEVEMENTS = [
  { id: 'first', tier: 'bronze', icon: '🔤', title: 'Первый символ', desc: 'Верный символ' },
  { id: 'typist', tier: 'bronze', icon: '⌨️', title: 'Печатор', desc: '10 символов' },
  { id: 'skilled', tier: 'bronze', icon: '🛠️', title: 'Умелец', desc: '100 символов' },
  { id: 'hero', tier: 'silver', icon: '🦸', title: 'Клавиатурный герой', desc: '500 символов' },
  { id: 'double', tier: 'bronze', icon: '✌️', title: 'Двойное комбо', desc: 'Комбо ×2' },
  { id: 'flawless', tier: 'silver', icon: '🎯', title: 'Безошибочник', desc: 'Комбо ×10' },
  { id: 'balance', tier: 'gold', icon: '⚖️', title: 'Идеальный баланс', desc: 'Комбо ×25' },
  { id: 'the-end', tier: 'silver', icon: '🏁', title: 'Это конец?', desc: 'Допечатать текст до конца' },
  { id: 'streak3', tier: 'silver', icon: '🔥', title: 'Серия из 3 дней', desc: 'Заниматься 3 дня подряд' },

  { id: 'chars1000', tier: 'silver', icon: '📜', title: 'Тысячник', desc: '1000 символов всего' },
  { id: 'chars5000', tier: 'gold', icon: '📚', title: 'Книжный червь', desc: '5000 символов всего' },
  { id: 'chars15000', tier: 'platinum', icon: '🗃️', title: 'Хранитель текстов', desc: '15 000 символов всего' },

  { id: 'combo50', tier: 'gold', icon: '⛓️', title: 'Неразрывная цепь', desc: 'Комбо ×50' },
  { id: 'combo100', tier: 'platinum', icon: '💎', title: 'Безупречная серия', desc: 'Комбо ×100' },

  { id: 'fast-fingers', tier: 'silver', icon: '💨', title: 'Быстрые пальцы', desc: '150 симв/мин на 100+ символах' },
  { id: 'turbo', tier: 'gold', icon: '🚀', title: 'Турбо', desc: '220 симв/мин на 100+ символах' },
  { id: 'lightning', tier: 'platinum', icon: '🌩️', title: 'Молния', desc: '280 симв/мин на 100+ символах' },

  { id: 'precise', tier: 'silver', icon: '🎯', title: 'Точный глаз', desc: '98%+ на завершённом тексте (50+ символов)' },
  { id: 'perfect', tier: 'gold', icon: '💯', title: 'Идеал', desc: '100% на завершённом тексте (100+ символов)' },

  { id: 'week-streak', tier: 'gold', icon: '📅', title: 'Неделя силы', desc: 'Заниматься 7 дней подряд' },
  { id: 'month-streak', tier: 'platinum', icon: '🗓️', title: 'Месяц дисциплины', desc: 'Заниматься 30 дней подряд' },

  { id: 'persistent', tier: 'silver', icon: '🪜', title: 'Настойчивый', desc: '10 попыток за всё время' },
  { id: 'veteran', tier: 'gold', icon: '🎓', title: 'Ветеран', desc: '50 попыток за всё время' },
  { id: 'century', tier: 'platinum', icon: '🏛️', title: 'Сотня попыток', desc: '100 попыток за всё время' },
  { id: 'finisher', tier: 'gold', icon: '✅', title: 'Доводчик', desc: '10 завершённых текстов' },

  { id: 'quest-first-steps', tier: 'bronze', icon: '👣', title: 'Квест: Первые шаги', desc: 'Награда за квест «Первые шаги»' },
  { id: 'quest-combo', tier: 'silver', icon: '🔗', title: 'Квест: Мастер комбо', desc: 'Награда за квест «Мастер комбо»' },
  { id: 'quest-accuracy', tier: 'silver', icon: '🎯', title: 'Квест: Точность', desc: 'Награда за квест «Точность»' },
  { id: 'quest-speed', tier: 'silver', icon: '💨', title: 'Квест: Скоростной забег', desc: 'Награда за квест «Скоростной забег»' },
  { id: 'quest-marathon', tier: 'gold', icon: '🏃', title: 'Квест: Марафонец', desc: 'Награда за квест «Марафонец»' },
  { id: 'quest-streak', tier: 'bronze', icon: '🔥', title: 'Квест: Три дня подряд', desc: 'Награда за квест «Три дня подряд»' }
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

export function tierLabel(tier) {
  return TIER_LABELS[tier] || TIER_LABELS.bronze;
}
