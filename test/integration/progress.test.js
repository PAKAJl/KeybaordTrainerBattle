const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, api, uniqueAlias } = require('../../test-utils/server');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

let srv;
let adminToken;

before(async () => {
  srv = await startTestServer();
  const res = await api(srv.baseUrl, '/api/admin/login', {
    method: 'POST',
    body: { password: ADMIN_PASSWORD }
  });
  assert.equal(res.status, 200);
  adminToken = res.data.token;
});

after(async () => {
  await srv.close();
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loginNew(prefix = 'student') {
  const alias = uniqueAlias(prefix);
  const res = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias, code: '1234' }
  });
  assert.equal(res.status, 200);
  return { alias, userId: res.data.userId, token: res.data.token };
}

function postResult(token, body) {
  return api(srv.baseUrl, '/api/results', { method: 'POST', token, body });
}

const ZERO_STATS = {
  attempts: 0,
  totalChars: 0,
  bestCpm: 0,
  bestCombo: 0,
  streakDays: 0,
  lastPracticeDate: ''
};

test('user tokens and admin tokens are not interchangeable', async () => {
  const user = await loginNew('roles');

  const adminAsUser = await api(srv.baseUrl, '/api/results/summary', { token: adminToken });
  assert.equal(adminAsUser.status, 401);
  assert.equal(adminAsUser.data.code, 'invalid_token');

  const userAsAdmin = await api(srv.baseUrl, '/api/admin/stats', { token: user.token });
  assert.equal(userAsAdmin.status, 401);

  const userAsAdminRounds = await api(srv.baseUrl, '/api/rounds/archive', { token: user.token });
  assert.equal(userAsAdminRounds.status, 401);

  const noToken = await api(srv.baseUrl, '/api/results/summary');
  assert.equal(noToken.status, 401);
  assert.equal(noToken.data.code, 'auth_required');
});

test('spoofed userId in the body is ignored; results, stats and achievements are isolated per student', async () => {
  const alice = await loginNew('alice');
  const bob = await loginNew('bob');

  const first = await postResult(alice.token, {
    userId: bob.userId,
    textId: 'text-1',
    cpm: 150,
    accuracy: 97,
    typedChars: 12,
    errors: 1,
    duration: 6,
    maxCombo: 3,
    completed: false
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.ok, true);
  assert.equal(first.data.stored, true);
  assert.equal(typeof first.data.resultId, 'string');
  assert.deepEqual(
    first.data.unlocked.map((u) => u.id),
    ['first', 'typist', 'double']
  );
  assert.deepEqual(
    first.data.achievements.map((a) => a.id),
    ['first', 'typist', 'double']
  );
  assert.equal(first.data.stats.attempts, 1);
  assert.equal(first.data.stats.totalChars, 12);
  assert.equal(first.data.stats.bestCpm, 150);
  assert.equal(first.data.stats.bestCombo, 3);
  assert.equal(first.data.stats.streakDays, 1);
  assert.match(first.data.stats.lastPracticeDate, /^\d{4}-\d{2}-\d{2}$/);

  // Alice's history contains the attempt under HER userId (not Bob's)
  const aliceHistory = await api(srv.baseUrl, '/api/results', { token: alice.token });
  assert.equal(aliceHistory.status, 200);
  assert.equal(aliceHistory.data.supported, true);
  assert.equal(aliceHistory.data.history.length, 1);
  assert.equal(aliceHistory.data.hasMore, false);
  assert.equal(aliceHistory.data.history[0].userId, alice.userId);
  assert.notEqual(aliceHistory.data.history[0].userId, bob.userId);
  assert.equal(aliceHistory.data.history[0].textId, 'text-1');
  assert.equal(aliceHistory.data.history[0].maxCombo, 3);
  assert.equal(aliceHistory.data.history[0].completed, false);

  // Bob has nothing
  const bobHistory = await api(srv.baseUrl, '/api/results', { token: bob.token });
  assert.equal(bobHistory.status, 200);
  assert.deepEqual(bobHistory.data.history, []);
  assert.equal(bobHistory.data.hasMore, false);

  const bobSummary = await api(srv.baseUrl, '/api/results/summary', { token: bob.token });
  assert.equal(bobSummary.status, 200);
  assert.deepEqual(bobSummary.data, { stats: ZERO_STATS, achievements: [] });

  const aliceSummary = await api(srv.baseUrl, '/api/results/summary', { token: alice.token });
  assert.equal(aliceSummary.data.stats.attempts, 1);
  assert.equal(aliceSummary.data.achievements.length, 3);
});

test('achievements accumulate without duplicates and unlock new rules on later attempts', async () => {
  const user = await loginNew('achiever');

  await postResult(user.token, {
    userId: user.userId,
    textId: 't1',
    cpm: 150,
    accuracy: 97,
    typedChars: 12,
    errors: 1,
    duration: 6,
    maxCombo: 3,
    completed: false
  });

  const second = await postResult(user.token, {
    userId: user.userId,
    textId: 't2',
    cpm: 250,
    accuracy: 100,
    typedChars: 600,
    errors: 0,
    duration: 144,
    maxCombo: 25,
    completed: true
  });
  assert.equal(second.status, 200);
  assert.deepEqual(
    second.data.unlocked.map((u) => u.id),
    ['skilled', 'hero', 'flawless', 'balance', 'the-end']
  );
  assert.equal(second.data.achievements.length, 8);
  assert.equal(second.data.stats.attempts, 2);
  assert.equal(second.data.stats.totalChars, 612);
  assert.equal(second.data.stats.bestCpm, 250);
  assert.equal(second.data.stats.bestCombo, 25);
  assert.equal(second.data.stats.streakDays, 1);

  const third = await postResult(user.token, {
    userId: user.userId,
    textId: 't3',
    cpm: 50,
    accuracy: 100,
    typedChars: 5,
    errors: 0,
    duration: 6,
    maxCombo: 1,
    completed: false
  });
  assert.deepEqual(third.data.unlocked, []);
  assert.equal(third.data.achievements.length, 8);
  assert.equal(third.data.stats.attempts, 3);
  assert.equal(third.data.stats.totalChars, 617);
  assert.equal(third.data.stats.bestCpm, 250);
  assert.equal(third.data.stats.bestCombo, 25);

  const summary = await api(srv.baseUrl, '/api/results/summary', { token: user.token });
  assert.equal(summary.data.stats.attempts, 3);
  assert.equal(summary.data.achievements.length, 8);
  assert.ok(summary.data.achievements.every((a) => typeof a.id === 'string' && a.unlockedAt));
  // No duplicate achievement ids
  assert.equal(new Set(summary.data.achievements.map((a) => a.id)).size, 8);
});

test('history is paginated with limit/before and stays newest first', async () => {
  const user = await loginNew('pager');

  for (let i = 1; i <= 5; i += 1) {
    const res = await postResult(user.token, {
      userId: user.userId,
      textId: `text-${i}`,
      cpm: i * 10,
      accuracy: 100,
      typedChars: 1,
      errors: 0,
      duration: 1,
      maxCombo: 0,
      completed: false
    });
    assert.equal(res.status, 200);
    await sleep(8);
  }

  const page1 = await api(srv.baseUrl, '/api/results?limit=2', { token: user.token });
  assert.equal(page1.status, 200);
  assert.equal(page1.data.history.length, 2);
  assert.equal(page1.data.hasMore, true);
  assert.deepEqual(page1.data.history.map((r) => r.cpm), [50, 40]);

  const cursor = page1.data.history[page1.data.history.length - 1].createdAt;
  const page2 = await api(
    srv.baseUrl,
    `/api/results?limit=2&before=${encodeURIComponent(cursor)}`,
    { token: user.token }
  );
  assert.equal(page2.data.history.length, 2);
  assert.equal(page2.data.hasMore, true);
  assert.deepEqual(page2.data.history.map((r) => r.cpm), [30, 20]);

  const cursor2 = page2.data.history[page2.data.history.length - 1].createdAt;
  const page3 = await api(
    srv.baseUrl,
    `/api/results?limit=2&before=${encodeURIComponent(cursor2)}`,
    { token: user.token }
  );
  assert.equal(page3.data.history.length, 1);
  assert.equal(page3.data.hasMore, false);
  assert.deepEqual(page3.data.history.map((r) => r.cpm), [10]);

  const all = await api(srv.baseUrl, '/api/results?limit=100', { token: user.token });
  assert.equal(all.data.history.length, 5);
  assert.equal(all.data.hasMore, false);
  assert.deepEqual(all.data.history.map((r) => r.cpm), [50, 40, 30, 20, 10]);

  const invalidLimit = await api(srv.baseUrl, '/api/results?limit=0', { token: user.token });
  assert.equal(invalidLimit.status, 400);
  assert.equal(invalidLimit.data.code, 'validation_error');

  const invalidBefore = await api(srv.baseUrl, '/api/results?before=not-a-date', { token: user.token });
  assert.equal(invalidBefore.status, 400);
  assert.equal(invalidBefore.data.code, 'validation_error');
});
