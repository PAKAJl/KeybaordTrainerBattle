const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  BUFFS,
  QUESTS,
  buildQuestState,
  evaluateQuests,
  getBuffs,
  aggregateEffects
} = require('../../server/services/quests');

test('all quest ids, reward achievement ids and buff ids are unique', () => {
  const questIds = QUESTS.map((q) => q.id);
  assert.equal(new Set(questIds).size, questIds.length);
  const buffIds = BUFFS.map((b) => b.id);
  assert.equal(new Set(buffIds).size, buffIds.length);
  const achIds = QUESTS.map((q) => q.reward.achievementId);
  assert.equal(new Set(achIds).size, achIds.length);
  for (const quest of QUESTS) {
    assert.ok(buffIds.includes(quest.reward.buffId));
  }
});

test('buildQuestState reports clamped progress and completion flags', () => {
  const stats = {
    attempts: 1,
    bestCombo: 20,
    bestCompletedAccuracy: 90,
    bestCpm: 140,
    totalChars: 1500,
    streakDays: 3
  };
  const state = buildQuestState(stats, [{ questId: 'marathon', completedAt: new Date('2026-01-01') }]);
  const byId = new Map(state.map((q) => [q.id, q]));
  assert.equal(byId.get('first-steps').progress, 1);
  assert.equal(byId.get('first-steps').done, false);
  assert.equal(byId.get('combo-master').progress, 15);
  assert.equal(byId.get('combo-master').done, true);
  assert.equal(byId.get('marathon').progress, 1000);
  assert.equal(byId.get('marathon').done, true);
  assert.ok(byId.get('marathon').completedAt);
  assert.equal(byId.get('three-day-streak').done, true);
});

test('evaluateQuests returns only newly completed quests', () => {
  const stats = { attempts: 3, bestCombo: 2, bestCompletedAccuracy: 0, bestCpm: 10, totalChars: 10, streakDays: 1 };
  const { newlyCompleted } = evaluateQuests(stats, []);
  assert.deepEqual(newlyCompleted.map((q) => q.id), ['first-steps']);
  const again = evaluateQuests(stats, [{ questId: 'first-steps' }]);
  assert.deepEqual(again.newlyCompleted, []);
});

test('getBuffs exposes all buffs, active subset and cumulative tiny totals', () => {
  const buffs = getBuffs([]);
  assert.equal(buffs.all.length, BUFFS.length);
  assert.equal(buffs.active.length, 0);
  assert.deepEqual(buffs.totals, {
    damageMultiplier: 1,
    critChanceAdd: 0,
    critMultiplier: 1,
    autoDamageMultiplier: 1,
    dropChanceMultiplier: 1,
    regenReduction: 0
  });

  const all = getBuffs(QUESTS.map((q) => q.id));
  assert.equal(all.active.length, BUFFS.length);
  assert.ok(all.all.every((b) => b.active));
  assert.equal(all.totals.damageMultiplier, 1.02);
  assert.equal(all.totals.critChanceAdd, 0.01);
  assert.equal(all.totals.dropChanceMultiplier, 1.05);
  assert.equal(all.totals.critMultiplier, 1.03);
  assert.equal(all.totals.autoDamageMultiplier, 1.05);
  assert.equal(all.totals.regenReduction, 0.02);
});

test('aggregateEffects caps stacked bonuses so balance cannot be broken', () => {
  const totals = aggregateEffects([
    { damageMultiplier: 2, critChanceAdd: 0.5, critMultiplier: 2, autoDamageMultiplier: 2, dropChanceMultiplier: 3, regenReduction: 0.9 }
  ]);
  assert.equal(totals.damageMultiplier, 1.1);
  assert.equal(totals.critChanceAdd, 0.05);
  assert.equal(totals.critMultiplier, 1.15);
  assert.equal(totals.autoDamageMultiplier, 1.15);
  assert.equal(totals.dropChanceMultiplier, 1.25);
  assert.equal(totals.regenReduction, 0.15);
});
