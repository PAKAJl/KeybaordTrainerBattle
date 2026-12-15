const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, api, uniqueAlias } = require('../../test-utils/server');

let srv;

before(async () => {
  srv = await startTestServer();
});

after(async () => {
  await srv.close();
});

async function login(prefix) {
  const alias = uniqueAlias(prefix);
  const res = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias, code: 'account-code' }
  });
  assert.equal(res.status, 200);
  return { alias, token: res.data.token, userId: res.data.userId };
}

test('account endpoint requires a student token', async () => {
  const res = await api(srv.baseUrl, '/api/results/account');
  assert.equal(res.status, 401);
  assert.equal(res.data.code, 'auth_required');
});

test('account page starts empty, then reflects lifetime stats, recent sessions, quests and buffs', async () => {
  const student = await login('account');
  const empty = await api(srv.baseUrl, '/api/results/account', { token: student.token });
  assert.equal(empty.status, 200);
  assert.equal(empty.data.alias, student.alias);
  assert.equal(empty.data.stats.attempts, 0);
  assert.equal(empty.data.stats.avgAccuracy, 0);
  assert.deepEqual(empty.data.recentSessions, []);
  assert.deepEqual(empty.data.achievements, []);
  assert.equal(empty.data.quests.length, 6);
  assert.equal(empty.data.buffs.all.length, 6);
  assert.equal(empty.data.buffs.active.length, 0);

  const payloadBase = {
    userId: student.userId,
    textId: 'text-account',
    cpm: 120,
    accuracy: 96,
    typedChars: 10,
    errors: 1,
    duration: 5,
    maxCombo: 1,
    completed: false
  };

  let lastRes;
  for (let i = 0; i < 3; i += 1) {
    const res = await api(srv.baseUrl, '/api/results', {
      method: 'POST',
      token: student.token,
      body: { ...payloadBase, cpm: 120 + i * 5 }
    });
    assert.equal(res.status, 200);
    lastRes = res;
  }
  assert.equal(lastRes.data.stats.attempts, 3);
  assert.ok(
    lastRes.data.newlyCompletedQuests.some((q) => q.id === 'first-steps'),
    'third attempt should complete the first-steps quest'
  );
  assert.ok(lastRes.data.unlocked.some((u) => u.id === 'quest-first-steps'));
  assert.ok(lastRes.data.buffs.active.some((b) => b.id === 'steady_hands'));

  const account = await api(srv.baseUrl, '/api/results/account', { token: student.token });
  assert.equal(account.status, 200);
  assert.equal(account.data.alias, student.alias);
  assert.equal(account.data.stats.attempts, 3);
  assert.equal(account.data.stats.totalChars, 30);
  assert.equal(account.data.stats.bestCpm, 130);
  assert.equal(account.data.stats.avgAccuracy, 96);
  assert.equal(account.data.stats.avgCpm, 125);
  assert.equal(account.data.stats.totalTime, 15);
  assert.equal(account.data.stats.totalErrors, 3);
  assert.equal(account.data.recentSessions.length, 3);
  assert.equal(account.data.recentSessions[0].cpm, 130, 'newest session first');
  assert.equal(account.data.recentSessions[2].cpm, 120);
  assert.ok(account.data.achievements.some((a) => a.id === 'first'));
  assert.ok(account.data.achievements.some((a) => a.id === 'quest-first-steps'));

  const firstQuest = account.data.quests.find((q) => q.id === 'first-steps');
  assert.equal(firstQuest.done, true);
  assert.equal(firstQuest.progress, 3);
  assert.ok(firstQuest.completedAt);
  const steadyHands = account.data.buffs.all.find((b) => b.id === 'steady_hands');
  assert.equal(steadyHands.active, true);
  assert.ok(account.data.buffs.totals.damageMultiplier > 1);
});
