// Server-side achievement rules (authoritative).
// UI metadata (icons, titles) lives in public/lib/achievements.mjs.
// Rules are evaluated against the finished attempt and the student's updated stats.

const ACHIEVEMENTS = [
  { id: 'first', check: ({ attempt }) => attempt.typedChars >= 1 },
  { id: 'typist', check: ({ attempt }) => attempt.typedChars >= 10 },
  { id: 'skilled', check: ({ attempt }) => attempt.typedChars >= 100 },
  { id: 'hero', check: ({ attempt }) => attempt.typedChars >= 500 },
  { id: 'double', check: ({ attempt }) => attempt.maxCombo >= 2 },
  { id: 'flawless', check: ({ attempt }) => attempt.maxCombo >= 10 },
  { id: 'balance', check: ({ attempt }) => attempt.maxCombo >= 25 },
  { id: 'the-end', check: ({ attempt }) => attempt.completed === true },
  { id: 'streak3', check: ({ stats }) => (Number(stats && stats.streakDays) || 0) >= 3 }
];

// Returns ids of achievements that are satisfied now but were not unlocked before.
// `alreadyUnlocked` may contain ids (strings) or objects with `achievementId`.
function evaluateAchievements({ attempt, stats, alreadyUnlocked = [] } = {}) {
  const unlocked = new Set(
    alreadyUnlocked.map((item) => (typeof item === 'string' ? item : item && item.achievementId))
  );
  const safeAttempt = attempt || {};
  const safeStats = stats || {};

  return ACHIEVEMENTS.filter(
    (achievement) =>
      !unlocked.has(achievement.id) && achievement.check({ attempt: safeAttempt, stats: safeStats })
  ).map((achievement) => achievement.id);
}

module.exports = { ACHIEVEMENTS, evaluateAchievements };
