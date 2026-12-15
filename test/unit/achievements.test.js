const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ACHIEVEMENTS, evaluateAchievements } = require('../../server/services/achievements');

const attempt = (overrides = {}) => ({ typedChars: 0, maxCombo: 0, completed: false, ...overrides });
const ids = (result) => result.map((id) => id);

function unlocked(overrides = {}, stats = { streakDays: 0 }, already = []) {
  return evaluateAchievements({ attempt: attempt(overrides), stats, alreadyUnlocked: already });
}

test('all achievement ids are unique and include the client-known set', () => {
  const allIds = ACHIEVEMENTS.map((a) => a.id);
  assert.equal(new Set(allIds).size, allIds.length);
  for (const id of [
    'first',
    'typist',
    'skilled',
    'hero',
    'double',
    'flawless',
    'balance',
    'the-end',
    'streak3',
    'chars1000',
    'chars5000',
    'chars15000',
    'combo50',
    'combo100',
    'fast-fingers',
    'turbo',
    'lightning',
    'precise',
    'perfect',
    'week-streak',
    'month-streak',
    'persistent',
    'veteran',
    'century',
    'finisher',
    'quest-first-steps',
    'quest-combo',
    'quest-accuracy',
    'quest-speed',
    'quest-marathon',
    'quest-streak'
  ]) {
    assert.ok(allIds.includes(id), `missing rule ${id}`);
  }
  for (const rule of ACHIEVEMENTS) {
    assert.equal(typeof rule.check, 'function');
    assert.ok(['bronze', 'silver', 'gold', 'platinum'].includes(rule.tier));
  }
});

test('char count achievements unlock at their boundaries', () => {
  assert.equal(unlocked({ typedChars: 0 }).includes('first'), false);
  assert.equal(unlocked({ typedChars: 1 }).includes('first'), true);

  assert.equal(unlocked({ typedChars: 9 }).includes('typist'), false);
  assert.equal(unlocked({ typedChars: 10 }).includes('typist'), true);

  assert.equal(unlocked({ typedChars: 99 }).includes('skilled'), false);
  assert.equal(unlocked({ typedChars: 100 }).includes('skilled'), true);

  assert.equal(unlocked({ typedChars: 499 }).includes('hero'), false);
  assert.equal(unlocked({ typedChars: 500 }).includes('hero'), true);
});

test('combo achievements unlock at their boundaries', () => {
  assert.equal(unlocked({ maxCombo: 1 }).includes('double'), false);
  assert.equal(unlocked({ maxCombo: 2 }).includes('double'), true);

  assert.equal(unlocked({ maxCombo: 9 }).includes('flawless'), false);
  assert.equal(unlocked({ maxCombo: 10 }).includes('flawless'), true);

  assert.equal(unlocked({ maxCombo: 24 }).includes('balance'), false);
  assert.equal(unlocked({ maxCombo: 25 }).includes('balance'), true);

  // A huge char count alone must not unlock combo achievements
  const noCombo = unlocked({ typedChars: 1000, maxCombo: 0 });
  assert.equal(noCombo.includes('double'), false);
  assert.equal(noCombo.includes('flawless'), false);
  assert.equal(noCombo.includes('balance'), false);
});

test('completion achievement requires a strictly true flag', () => {
  assert.equal(unlocked({ completed: false }).includes('the-end'), false);
  assert.equal(unlocked({ completed: true }).includes('the-end'), true);
  assert.equal(unlocked({ completed: 1 }).includes('the-end'), false);
  assert.equal(unlocked({ completed: 'true' }).includes('the-end'), false);
});

test('streak achievement is based on accumulated stats', () => {
  assert.equal(unlocked({}, { streakDays: 2 }).includes('streak3'), false);
  assert.equal(unlocked({}, { streakDays: 3 }).includes('streak3'), true);
  assert.equal(unlocked({}, { streakDays: 10 }).includes('streak3'), true);
  assert.equal(unlocked({}, {}).includes('streak3'), false);
  assert.equal(unlocked({}, undefined).includes('streak3'), false);
});

test('a single great attempt unlocks all attempt-based achievements in rule order', () => {
  const result = unlocked({ typedChars: 500, maxCombo: 25, completed: true }, { streakDays: 0 });
  assert.deepEqual(ids(result), ['first', 'typist', 'skilled', 'hero', 'double', 'flawless', 'balance', 'the-end']);
});

test('a single great attempt on the third streak day unlocks all attempt and streak rules', () => {
  const result = unlocked({ typedChars: 500, maxCombo: 25, completed: true }, { streakDays: 3 });
  assert.deepEqual(ids(result), [
    'first',
    'typist',
    'skilled',
    'hero',
    'double',
    'flawless',
    'balance',
    'the-end',
    'streak3'
  ]);
});

test('new tiers unlock only at their exact boundaries', () => {
  assert.equal(
    unlocked({ typedChars: 100, cpm: 149, accuracy: 100, completed: true }, { totalChars: 999 }).includes(
      'fast-fingers'
    ),
    false
  );
  assert.equal(
    unlocked({ typedChars: 100, cpm: 150, accuracy: 100, completed: true }, { totalChars: 1000 }).includes(
      'fast-fingers'
    ),
    true
  );
  assert.equal(
    unlocked({ typedChars: 100, cpm: 280, accuracy: 100, completed: true }, { totalChars: 5000 }).includes(
      'lightning'
    ),
    true
  );
  assert.equal(unlocked({ combo50: 0, maxCombo: 49 }).includes('combo50'), false);
  assert.equal(unlocked({ maxCombo: 50 }).includes('combo50'), true);
  assert.equal(unlocked({ maxCombo: 100 }).includes('combo100'), true);
  assert.equal(unlocked({}, { totalChars: 14999 }).includes('chars15000'), false);
  assert.equal(unlocked({}, { totalChars: 15000 }).includes('chars15000'), true);
  assert.equal(unlocked({}, { streakDays: 7 }).includes('week-streak'), true);
  assert.equal(unlocked({}, { streakDays: 29 }).includes('month-streak'), false);
  assert.equal(unlocked({}, { streakDays: 30 }).includes('month-streak'), true);
  assert.equal(unlocked({}, { attempts: 10 }).includes('persistent'), true);
  assert.equal(unlocked({}, { attempts: 100 }).includes('century'), true);
  assert.equal(unlocked({}, { completedAttempts: 9 }).includes('finisher'), false);
  assert.equal(unlocked({}, { completedAttempts: 10 }).includes('finisher'), true);
});

test('quest-only achievements are never granted by the rule evaluator', () => {
  const allStats = { streakDays: 30, totalChars: 20000, attempts: 100, completedAttempts: 100 };
  const result = evaluateAchievements({
    attempt: { typedChars: 5000, maxCombo: 100, completed: true, accuracy: 100, cpm: 300 },
    stats: allStats,
    alreadyUnlocked: []
  });
  assert.equal(result.some((id) => id.startsWith('quest-')), false);
});

test('already unlocked achievements are excluded (strings or objects)', () => {
  const attemptData = { typedChars: 500, maxCombo: 25, completed: true };
  const stats = { streakDays: 3 };

  assert.deepEqual(
    evaluateAchievements({ attempt: attemptData, stats, alreadyUnlocked: ['first', 'typist', 'streak3'] }),
    ['skilled', 'hero', 'double', 'flawless', 'balance', 'the-end']
  );

  assert.deepEqual(
    evaluateAchievements({
      attempt: attemptData,
      stats,
      alreadyUnlocked: [{ achievementId: 'hero' }, { achievementId: 'the-end' }]
    }),
    ['first', 'typist', 'skilled', 'double', 'flawless', 'balance', 'streak3']
  );

  const all = ACHIEVEMENTS.map((a) => ({ achievementId: a.id }));
  assert.deepEqual(evaluateAchievements({ attempt: attemptData, stats, alreadyUnlocked: all }), []);
});

test('evaluateAchievements tolerates missing input', () => {
  assert.deepEqual(evaluateAchievements(), []);
  assert.deepEqual(evaluateAchievements({}), []);
  assert.deepEqual(evaluateAchievements({ attempt: {}, stats: {}, alreadyUnlocked: [] }), []);
});
