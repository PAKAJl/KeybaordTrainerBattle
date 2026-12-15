const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createMemoryProgressRepo } = require('../../server/repositories/progressRepo');
const { createProgressService, normalizeStats, DEFAULT_STATS } = require('../../server/services/progressService');

function makeService(start = new Date(2026, 2, 10, 12, 0, 0)) {
  const repo = createMemoryProgressRepo();
  let current = new Date(start.getTime());
  const service = createProgressService(repo, { now: () => new Date(current.getTime()) });
  return {
    repo,
    service,
    advanceDays(days) {
      current = new Date(current.getFullYear(), current.getMonth(), current.getDate() + days, 12, 0, 0);
    },
    advanceMs(ms) {
      current = new Date(current.getTime() + ms);
    }
  };
}

const baseAttempt = {
  userId: 'u1',
  textId: 't1',
  cpm: 120,
  accuracy: 95,
  typedChars: 10,
  errors: 1,
  duration: 10,
  maxCombo: 2,
  completed: false
};

test('normalizeStats fills defaults and coerces values', () => {
  assert.deepEqual(DEFAULT_STATS, {
    attempts: 0,
    totalChars: 0,
    bestCpm: 0,
    bestCombo: 0,
    streakDays: 0,
    lastPracticeDate: '',
    totalErrors: 0,
    totalDuration: 0,
    completedAttempts: 0,
    accuracySum: 0,
    cpmSum: 0,
    bestCompletedAccuracy: 0
  });
  assert.deepEqual(normalizeStats(undefined), DEFAULT_STATS);
  assert.deepEqual(normalizeStats({ attempts: '3', totalChars: '50', bestCpm: '80' }), {
    attempts: 3,
    totalChars: 50,
    bestCpm: 80,
    bestCombo: 0,
    streakDays: 0,
    lastPracticeDate: '',
    totalErrors: 0,
    totalDuration: 0,
    completedAttempts: 0,
    accuracySum: 0,
    cpmSum: 0,
    bestCompletedAccuracy: 0
  });
  assert.equal(normalizeStats({ lastPracticeDate: 123 }).lastPracticeDate, '');
});

test('recordAttempt saves the result and unlocks attempt-based achievements', async () => {
  const { service, repo } = makeService();
  const res = await service.recordAttempt(baseAttempt);

  assert.deepEqual(res.unlocked.map((u) => u.id), ['first', 'typist', 'double']);
  assert.ok(res.unlocked.every((u) => u.unlockedAt instanceof Date));
  assert.deepEqual(res.achievements.map((a) => a.id), ['first', 'typist', 'double']);

  assert.equal(res.result.userId, 'u1');
  assert.equal(res.result.textId, 't1');
  assert.equal(res.result.typedChars, 10);
  assert.equal(res.result.maxCombo, 2);
  assert.equal(res.result.completed, false);
  assert.equal(res.result.createdAt.toISOString(), new Date(2026, 2, 10, 12, 0, 0).toISOString());

  assert.deepEqual(res.stats, {
    attempts: 1,
    totalChars: 10,
    bestCpm: 120,
    bestCombo: 2,
    streakDays: 1,
    lastPracticeDate: '2026-03-10',
    totalErrors: 1,
    totalDuration: 10,
    completedAttempts: 0,
    accuracySum: 95,
    cpmSum: 120,
    bestCompletedAccuracy: 0
  });

  const stored = await repo.listResults('u1');
  assert.equal(stored.length, 1);
  assert.equal(stored[0]._id, res.result._id);
});

test('second attempt on the same day keeps the streak, bests and does not duplicate achievements', async () => {
  const { service, advanceMs } = makeService();
  await service.recordAttempt(baseAttempt);
  advanceMs(3600 * 1000);

  const second = await service.recordAttempt({
    ...baseAttempt,
    typedChars: 5,
    maxCombo: 1,
    cpm: 80,
    accuracy: 80
  });

  assert.deepEqual(second.unlocked, []);
  assert.deepEqual(second.achievements.map((a) => a.id), ['first', 'typist', 'double']);
  assert.deepEqual(second.stats, {
    attempts: 2,
    totalChars: 15,
    bestCpm: 120,
    bestCombo: 2,
    streakDays: 1,
    lastPracticeDate: '2026-03-10',
    totalErrors: 2,
    totalDuration: 20,
    completedAttempts: 0,
    accuracySum: 175,
    cpmSum: 200,
    bestCompletedAccuracy: 0
  });
});

test('streak grows on consecutive days and unlocks streak3 on the third day', async () => {
  const { service, advanceDays } = makeService();
  const day1 = await service.recordAttempt({ ...baseAttempt, typedChars: 1, maxCombo: 0 });
  assert.equal(day1.stats.streakDays, 1);

  advanceDays(1);
  const day2 = await service.recordAttempt({ ...baseAttempt, typedChars: 1, maxCombo: 0 });
  assert.equal(day2.stats.streakDays, 2);
  assert.equal(day2.stats.lastPracticeDate, '2026-03-11');
  assert.equal(day2.unlocked.some((u) => u.id === 'streak3'), false);

  advanceDays(1);
  const day3 = await service.recordAttempt({ ...baseAttempt, typedChars: 1, maxCombo: 0 });
  assert.equal(day3.stats.streakDays, 3);
  assert.equal(day3.stats.lastPracticeDate, '2026-03-12');
  assert.deepEqual(day3.unlocked.map((u) => u.id), [
    'streak3',
    'quest-first-steps',
    'quest-streak'
  ]);
  assert.deepEqual(day3.newlyCompletedQuests.map((q) => q.id), [
    'first-steps',
    'three-day-streak'
  ]);
  assert.equal(day3.buffs.active.length, 2);

  // Same day again: streak is unchanged and streak3 is not reported twice
  advanceDays(0);
  const day3again = await service.recordAttempt({ ...baseAttempt, typedChars: 1, maxCombo: 0 });
  assert.equal(day3again.stats.streakDays, 3);
  assert.deepEqual(day3again.unlocked, []);
});

test('streak resets after a gap of more than one day', async () => {
  const { service, advanceDays } = makeService();
  await service.recordAttempt({ ...baseAttempt, typedChars: 1, maxCombo: 0 });
  advanceDays(1);
  await service.recordAttempt({ ...baseAttempt, typedChars: 1, maxCombo: 0 });
  assert.equal((await service.getSummary('u1')).stats.streakDays, 2);

  // Skip one day: streak must restart from 1
  advanceDays(2);
  const afterGap = await service.recordAttempt({ ...baseAttempt, typedChars: 1, maxCombo: 0 });
  assert.equal(afterGap.stats.streakDays, 1);
  assert.equal(afterGap.stats.lastPracticeDate, '2026-03-13');
});

test('bestCpm/bestCombo only grow and lifetime totals accumulate', async () => {
  const { service } = makeService();
  const big = await service.recordAttempt({
    ...baseAttempt,
    typedChars: 500,
    maxCombo: 25,
    completed: true,
    cpm: 300,
    accuracy: 98,
    errors: 0
  });
  assert.deepEqual(big.unlocked.map((u) => u.id), [
    'first',
    'typist',
    'skilled',
    'hero',
    'double',
    'flawless',
    'balance',
    'the-end',
    'fast-fingers',
    'turbo',
    'lightning',
    'precise',
    'quest-combo',
    'quest-accuracy',
    'quest-speed'
  ]);
  assert.deepEqual(big.newlyCompletedQuests.map((q) => q.id), [
    'combo-master',
    'precision',
    'speed-run'
  ]);
  assert.equal(big.stats.bestCpm, 300);
  assert.equal(big.stats.bestCombo, 25);

  const small = await service.recordAttempt({
    ...baseAttempt,
    typedChars: 5,
    maxCombo: 1,
    cpm: 50,
    accuracy: 70
  });
  assert.deepEqual(small.unlocked, []);
  assert.equal(small.stats.attempts, 2);
  assert.equal(small.stats.totalChars, 505);
  assert.equal(small.stats.bestCpm, 300);
  assert.equal(small.stats.bestCombo, 25);
});

test('different students are isolated (results, stats, achievements)', async () => {
  const { service } = makeService();
  await service.recordAttempt({ ...baseAttempt, userId: 'a' });

  const bSummary = await service.getSummary('b');
  assert.deepEqual(bSummary.stats, DEFAULT_STATS);
  assert.deepEqual(bSummary.achievements, []);
  assert.equal(bSummary.quests.length, 6);
  assert.ok(bSummary.quests.every((q) => !q.done && q.progress === 0));
  assert.equal(bSummary.buffs.active.length, 0);
  assert.deepEqual((await service.getHistory('b')).items, []);

  const bResult = await service.recordAttempt({ ...baseAttempt, userId: 'b', typedChars: 1, maxCombo: 0 });
  assert.deepEqual(bResult.unlocked.map((u) => u.id), ['first']);
  assert.equal(bResult.stats.totalChars, 1);

  const aSummary = await service.getSummary('a');
  assert.equal(aSummary.stats.totalChars, 10);
  assert.equal(aSummary.achievements.length, 3);
  assert.equal((await service.getHistory('a')).items.length, 1);
  assert.equal((await service.getHistory('b')).items.length, 1);
});

test('getSummary returns normalized stats and all unlocked achievements for unknown users', async () => {
  const { service } = makeService();
  const unknown = await service.getSummary('nobody');
  assert.deepEqual(unknown.stats, DEFAULT_STATS);
  assert.deepEqual(unknown.achievements, []);
  assert.equal(unknown.quests.length, 6);
  assert.equal(unknown.buffs.all.length, 6);
  assert.equal(unknown.buffs.active.length, 0);

  await service.recordAttempt(baseAttempt);
  const summary = await service.getSummary('u1');
  assert.deepEqual(summary.achievements.map((a) => a.id), ['first', 'typist', 'double']);
  assert.ok(summary.achievements.every((a) => a.unlockedAt instanceof Date));
  assert.deepEqual(
    summary.achievements.map((a) => Object.keys(a).sort()),
    [
      ['id', 'unlockedAt'],
      ['id', 'unlockedAt'],
      ['id', 'unlockedAt']
    ]
  );
});

test('getHistory paginates newest first with limit and before cursor', async () => {
  const { service, advanceMs } = makeService();
  for (let i = 1; i <= 5; i += 1) {
    await service.recordAttempt({
      ...baseAttempt,
      cpm: i * 10,
      typedChars: 1,
      maxCombo: 0,
      errors: 0,
      textId: `t${i}`
    });
    advanceMs(60000);
  }

  const page1 = await service.getHistory('u1', { limit: 2 });
  assert.equal(page1.hasMore, true);
  assert.deepEqual(page1.items.map((r) => r.cpm), [50, 40]);

  const page2 = await service.getHistory('u1', {
    limit: 2,
    before: page1.items[page1.items.length - 1].createdAt
  });
  assert.equal(page2.hasMore, true);
  assert.deepEqual(page2.items.map((r) => r.cpm), [30, 20]);

  const page3 = await service.getHistory('u1', {
    limit: 2,
    before: page2.items[page2.items.length - 1].createdAt
  });
  assert.equal(page3.hasMore, false);
  assert.deepEqual(page3.items.map((r) => r.cpm), [10]);

  const all = await service.getHistory('u1');
  assert.equal(all.hasMore, false);
  assert.equal(all.items.length, 5);
  assert.deepEqual(all.items.map((r) => r.cpm), [50, 40, 30, 20, 10]);

  // limit is clamped to a sane range
  const clamped = await service.getHistory('u1', { limit: 1000 });
  assert.equal(clamped.items.length, 5);
  const minimum = await service.getHistory('u1', { limit: -5 });
  assert.equal(minimum.items.length, 1);
  assert.equal(minimum.hasMore, true);
});

test('recordAttempt coerces messy input safely', async () => {
  const { service } = makeService();
  const res = await service.recordAttempt({
    userId: 'u1',
    textId: 't1',
    cpm: '130.6',
    accuracy: '95.4',
    typedChars: '12',
    errors: '-1',
    duration: '5.6',
    maxCombo: '3',
    completed: 1
  });

  assert.equal(res.result.cpm, 131);
  assert.equal(res.result.accuracy, 95);
  assert.equal(res.result.typedChars, 12);
  assert.equal(res.result.errors, 0);
  assert.equal(res.result.duration, 6);
  assert.equal(res.result.maxCombo, 3);
  assert.equal(res.result.completed, true);
  assert.equal(res.stats.bestCpm, 131);

  const minimal = await service.recordAttempt({ userId: 'u2' });
  assert.equal(minimal.result.cpm, 0);
  assert.equal(minimal.result.typedChars, 0);
  assert.equal(minimal.result.completed, false);
  assert.deepEqual(minimal.unlocked, []);
  assert.equal(minimal.stats.streakDays, 1);
});
