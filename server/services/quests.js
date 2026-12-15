// Account quests and their small, permanent account-wide buffs.
// Quests are evaluated against lifetime stats after every saved attempt.
// Each quest grants one achievement (see achievements.js) and one buff.
// Buff effects are deliberately tiny and capped so they never break balance.

const clamps = {
  damageMultiplier: { min: 1, max: 1.1 },
  critChanceAdd: { min: 0, max: 0.05 },
  critMultiplier: { min: 1, max: 1.15 },
  autoDamageMultiplier: { min: 1, max: 1.15 },
  dropChanceMultiplier: { min: 1, max: 1.25 },
  regenReduction: { min: 0, max: 0.15 }
};

const BUFFS = [
  {
    id: 'steady_hands',
    title: 'Твёрдые руки',
    desc: '+2% урона по боссам',
    icon: '💪',
    effects: { damageMultiplier: 1.02 }
  },
  {
    id: 'sharp_focus',
    title: 'Острый взгляд',
    desc: '+1% шанс крита',
    icon: '🎯',
    effects: { critChanceAdd: 0.01 }
  },
  {
    id: 'lucky_charm',
    title: 'Удача ученика',
    desc: '+5% шанс выпадения предметов',
    icon: '🍀',
    effects: { dropChanceMultiplier: 1.05 }
  },
  {
    id: 'rapid_mind',
    title: 'Быстрый разум',
    desc: '+3% сила критов',
    icon: '⚡',
    effects: { critMultiplier: 1.03 }
  },
  {
    id: 'endurance',
    title: 'Выносливость',
    desc: '+5% автоурон',
    icon: '🔥',
    effects: { autoDamageMultiplier: 1.05 }
  },
  {
    id: 'calm_presence',
    title: 'Спокойствие',
    desc: '-2% регенерация босса',
    icon: '🧘',
    effects: { regenReduction: 0.02 }
  }
];

const BUFF_BY_ID = new Map(BUFFS.map((buff) => [buff.id, buff]));

const QUESTS = [
  {
    id: 'first-steps',
    title: 'Первые шаги',
    desc: 'Выполните 3 попытки',
    icon: '👣',
    target: 3,
    unit: 'попытки',
    progress: (stats) => Number(stats.attempts) || 0,
    reward: { achievementId: 'quest-first-steps', buffId: 'steady_hands' }
  },
  {
    id: 'combo-master',
    title: 'Мастер комбо',
    desc: 'Достигните комбо ×15 в одной попытке',
    icon: '🔗',
    target: 15,
    unit: 'комбо',
    progress: (stats) => Number(stats.bestCombo) || 0,
    reward: { achievementId: 'quest-combo', buffId: 'sharp_focus' }
  },
  {
    id: 'precision',
    title: 'Точность',
    desc: 'Завершите текст с точностью не ниже 98%',
    icon: '🎯',
    target: 98,
    unit: '%',
    progress: (stats) => Number(stats.bestCompletedAccuracy) || 0,
    reward: { achievementId: 'quest-accuracy', buffId: 'lucky_charm' }
  },
  {
    id: 'speed-run',
    title: 'Скоростной забег',
    desc: 'Достигните скорости 150 симв/мин',
    icon: '💨',
    target: 150,
    unit: 'симв/мин',
    progress: (stats) => Number(stats.bestCpm) || 0,
    reward: { achievementId: 'quest-speed', buffId: 'rapid_mind' }
  },
  {
    id: 'marathon',
    title: 'Марафонец',
    desc: 'Напечатайте 1000 символов всего',
    icon: '🏃',
    target: 1000,
    unit: 'символов',
    progress: (stats) => Number(stats.totalChars) || 0,
    reward: { achievementId: 'quest-marathon', buffId: 'endurance' }
  },
  {
    id: 'three-day-streak',
    title: 'Три дня подряд',
    desc: 'Занимайтесь 3 дня подряд',
    icon: '🔥',
    target: 3,
    unit: 'дней',
    progress: (stats) => Number(stats.streakDays) || 0,
    reward: { achievementId: 'quest-streak', buffId: 'calm_presence' }
  }
];

const QUEST_BY_ID = new Map(QUESTS.map((quest) => [quest.id, quest]));

function clampProgress(quest, stats) {
  const raw = Math.max(0, Number(quest.progress(stats || {})) || 0);
  return Math.min(raw, quest.target);
}

// Builds the UI-ready quest state. `completedRecords` is the list returned by
// repo.getQuests(): [{ questId, completedAt }].
function buildQuestState(stats, completedRecords = []) {
  const completedById = new Map(
    completedRecords
      .filter((record) => record && record.questId)
      .map((record) => [record.questId, record])
  );
  return QUESTS.map((quest) => {
    const record = completedById.get(quest.id);
    const progress = record ? quest.target : clampProgress(quest, stats);
    const done = Boolean(record) || progress >= quest.target;
    return {
      id: quest.id,
      title: quest.title,
      desc: quest.desc,
      icon: quest.icon,
      target: quest.target,
      unit: quest.unit,
      progress,
      done,
      completedAt: record ? record.completedAt : null,
      reward: { ...quest.reward }
    };
  });
}

function evaluateQuests(stats, completedRecords = []) {
  const doneIds = new Set(
    (Array.isArray(completedRecords) ? completedRecords : [])
      .map((record) => (typeof record === 'string' ? record : record && record.questId))
      .filter(Boolean)
  );
  const safeStats = stats || {};
  const newlyCompleted = [];
  for (const quest of QUESTS) {
    if (doneIds.has(quest.id)) continue;
    if (clampProgress(quest, safeStats) >= quest.target) {
      newlyCompleted.push(quest);
    }
  }
  return { quests: buildQuestState(safeStats, completedRecords), newlyCompleted };
}

function aggregateEffects(effectsList) {
  const totals = {
    damageMultiplier: 1,
    critChanceAdd: 0,
    critMultiplier: 1,
    autoDamageMultiplier: 1,
    dropChanceMultiplier: 1,
    regenReduction: 0
  };
  for (const effects of effectsList) {
    if (!effects) continue;
    for (const key of Object.keys(totals)) {
      const value = Number(effects[key]);
      if (!Number.isFinite(value)) continue;
      if (key === 'critChanceAdd' || key === 'regenReduction') totals[key] += value;
      else if (value > 0) totals[key] *= value;
    }
  }
  for (const [key, limits] of Object.entries(clamps)) {
    totals[key] = Math.min(limits.max, Math.max(limits.min, totals[key]));
  }
  return totals;
}

function getBuffs(completedQuestIds = []) {
  const completed = new Set(
    (Array.isArray(completedQuestIds) ? completedQuestIds : [])
      .map((item) => (typeof item === 'string' ? item : item && item.questId))
      .filter(Boolean)
  );
  const activeBuffIds = new Set();
  for (const questId of completed) {
    const quest = QUEST_BY_ID.get(questId);
    if (quest) activeBuffIds.add(quest.reward.buffId);
  }
  const all = BUFFS.map((buff) => ({
    id: buff.id,
    title: buff.title,
    desc: buff.desc,
    icon: buff.icon,
    active: activeBuffIds.has(buff.id)
  }));
  const active = all.filter((buff) => buff.active);
  const totals = aggregateEffects(
    BUFFS.filter((buff) => activeBuffIds.has(buff.id)).map((buff) => buff.effects)
  );
  return { active, all, totals };
}

// Reward metadata for a freshly completed quest (used by recordAttempt response).
function getQuestReward(questId) {
  const quest = QUEST_BY_ID.get(questId);
  if (!quest) return null;
  return {
    id: quest.id,
    title: quest.title,
    desc: quest.desc,
    icon: quest.icon,
    reward: {
      ...quest.reward,
      buff: BUFF_BY_ID.get(quest.reward.buffId) || null
    }
  };
}

module.exports = {
  BUFFS,
  QUESTS,
  buildQuestState,
  evaluateQuests,
  getBuffs,
  getQuestReward,
  aggregateEffects
};
