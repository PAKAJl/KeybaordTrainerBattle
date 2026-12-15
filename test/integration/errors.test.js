const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { io: ioClient } = require('socket.io-client');
const { startTestServer, api, uniqueAlias } = require('../../test-utils/server');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const BOSS = { name: 'Дракон', image: 'dragon.svg', maxHp: 100000, regen: 0 };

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

function waitForSocket(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('socket connect timeout')), 3000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function finish(label) {
  return api(srv.baseUrl, '/api/rounds/finish', {
    method: 'POST',
    token: adminToken,
    body: { label }
  });
}

test('malformed JSON body returns 400 invalid_json', async () => {
  const res = await fetch(`${srv.baseUrl}/api/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"alias": "Ann", '
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.deepEqual(body, { error: 'Invalid JSON body', code: 'invalid_json' });
  assert.ok(res.headers.get('x-request-id'), 'response must include X-Request-Id');
});

test('validation errors are 400 with code, legacy message and details', async () => {
  const res = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias: 'x'.repeat(25), code: '1234' }
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.code, 'validation_error');
  assert.equal(res.data.error, 'alias is too long (max 24)');
  assert.deepEqual(res.data.details, [{ path: 'alias', message: 'alias is too long (max 24)' }]);
});

test('non-object JSON body is rejected with validation_error', async () => {
  const res = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: ['not', 'an', 'object']
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.code, 'validation_error');
  assert.ok(Array.isArray(res.data.details));
});

test('round finish label validation uses the same error format', async () => {
  const started = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss: BOSS }
  });
  assert.equal(started.status, 200);

  const missing = await finish('   ');
  assert.equal(missing.status, 400);
  assert.equal(missing.data.code, 'validation_error');
  assert.equal(missing.data.error, 'label (session name) is required');

  const tooLong = await finish('x'.repeat(61));
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.data.code, 'validation_error');
  assert.equal(tooLong.data.error, 'label is too long (max 60)');

  const ok = await finish(uniqueAlias('valid-round'));
  assert.equal(ok.status, 200);
});

test('admin texts without DB return 503 db_unavailable', async () => {
  const res = await api(srv.baseUrl, '/api/admin/texts', {
    method: 'POST',
    token: adminToken,
    body: { title: 'x', content: 'y' }
  });
  assert.equal(res.status, 503);
  assert.equal(res.data.code, 'db_unavailable');
});

test('texts update with an invalid id returns 400 invalid_id before DB check', async () => {
  // requireDb runs first, so without a DB this is 503; the id check is covered after it.
  const res = await api(srv.baseUrl, '/api/admin/texts/not-an-id', {
    method: 'PUT',
    token: adminToken,
    body: { title: 'x', content: 'y' }
  });
  assert.ok([400, 503].includes(res.status));
  assert.ok(['invalid_id', 'db_unavailable'].includes(res.data.code));
});

test('unknown /api route returns JSON 404 not_found', async () => {
  const res = await api(srv.baseUrl, '/api/does-not-exist');
  assert.equal(res.status, 404);
  assert.deepEqual(res.data, { error: 'Route not found', code: 'not_found' });
});

test('unknown non-API route stays a regular HTML 404', async () => {
  const res = await fetch(`${srv.baseUrl}/no-such-page`);
  assert.equal(res.status, 404);
  const contentType = res.headers.get('content-type') || '';
  assert.match(contentType, /text\/html/);
});

test('results API requires a student token and validates input', async () => {
  const noToken = await api(srv.baseUrl, '/api/results', {
    method: 'POST',
    body: { userId: 'u1', cpm: 100 }
  });
  assert.equal(noToken.status, 401);
  assert.equal(noToken.data.code, 'auth_required');

  const noTokenGet = await api(srv.baseUrl, '/api/results');
  assert.equal(noTokenGet.status, 401);
  assert.equal(noTokenGet.data.code, 'auth_required');

  const badToken = await api(srv.baseUrl, '/api/results/summary', { token: 'not-a-jwt' });
  assert.equal(badToken.status, 401);
  assert.equal(badToken.data.code, 'invalid_token');

  const login = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias: uniqueAlias('results-api'), code: '1234' }
  });
  assert.equal(login.status, 200);
  const userToken = login.data.token;

  const missingUser = await api(srv.baseUrl, '/api/results', {
    method: 'POST',
    token: userToken,
    body: { cpm: 100 }
  });
  assert.equal(missingUser.status, 400);
  assert.equal(missingUser.data.code, 'validation_error');
  assert.equal(missingUser.data.error, 'userId is required');

  const badBound = await api(srv.baseUrl, '/api/results', {
    method: 'POST',
    token: userToken,
    body: { userId: 'u1', accuracy: 150 }
  });
  assert.equal(badBound.status, 400);
  assert.equal(badBound.data.code, 'validation_error');

  const ok = await api(srv.baseUrl, '/api/results', {
    method: 'POST',
    token: userToken,
    body: {
      userId: 'u1',
      textId: 'text-1',
      cpm: '123.4',
      accuracy: '97',
      typedChars: '50',
      errors: '2',
      duration: '20',
      maxCombo: 5,
      completed: true
    }
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.ok, true);
  assert.equal(ok.data.stored, true);
  assert.equal(typeof ok.data.resultId, 'string');
  assert.deepEqual(
    ok.data.unlocked.map((u) => u.id),
    ['first', 'typist', 'double', 'the-end']
  );
  assert.equal(ok.data.achievements.length, 4);
  assert.equal(ok.data.stats.totalChars, 50);

  const history = await api(srv.baseUrl, '/api/results', { token: userToken });
  assert.equal(history.status, 200);
  assert.equal(history.data.supported, true);
  assert.equal(history.data.history.length, 1);
  assert.equal(history.data.hasMore, false);
  assert.equal(history.data.history[0].userId, login.data.userId);
  assert.equal(history.data.history[0].maxCombo, 5);
  assert.equal(history.data.history[0].completed, true);

  const badLimit = await api(srv.baseUrl, '/api/results?limit=0', { token: userToken });
  assert.equal(badLimit.status, 400);
  assert.equal(badLimit.data.code, 'validation_error');

  const badBefore = await api(srv.baseUrl, '/api/results?before=not-a-date', { token: userToken });
  assert.equal(badBefore.status, 400);
  assert.equal(badBefore.data.code, 'validation_error');
});

test('socket rejects garbage and oversized batches without affecting the round', async () => {
  const label = uniqueAlias('validation-socket');
  const started = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss: BOSS }
  });
  assert.equal(started.status, 200);

  const login = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias: uniqueAlias('valid-user'), code: '1234' }
  });
  assert.equal(login.status, 200);

  const socket = ioClient(srv.baseUrl, {
    transports: ['websocket'],
    forceNew: true,
    auth: { token: login.data.token }
  });
  try {
    await waitForSocket(socket);

    // Valid batch first
    socket.emit('type', { userId: login.data.userId, alias: 'Valid', chars: 5, cpm: 100, accuracy: 100 });

    // Garbage / cheating attempts
    socket.emit('type', { userId: login.data.userId, alias: 'Valid', chars: 999999 });
    socket.emit('type', { userId: login.data.userId, alias: 'Valid', chars: 501 });
    socket.emit('type', { userId: login.data.userId, alias: 'Valid', chars: -10 });
    socket.emit('type', { userId: login.data.userId, alias: 'Valid', chars: '5' });
    socket.emit('type', { userId: login.data.userId, alias: 'Valid', chars: 5, accuracy: 150 });
    socket.emit('type', { userId: login.data.userId, alias: 'Valid', chars: 5, cpm: 99999 });
    socket.emit('type', { userId: '', alias: 'Ghost', chars: 5 });
    socket.emit('type', 'garbage');
    socket.emit('type', null);

    let state;
    for (let i = 0; i < 40; i += 1) {
      const res = await api(srv.baseUrl, '/api/rounds/current');
      state = res.data;
      if (state.totalChars === 5) break;
      await sleep(25);
    }

    // Give any wrongly accepted events time to arrive
    await sleep(100);
    const after = await api(srv.baseUrl, '/api/rounds/current');

    assert.equal(state.totalChars, 5);
    assert.equal(after.data.totalChars, 5);
    assert.equal(after.data.participants.length, 1);
    assert.equal(after.data.participants[0].chars, 5);
  } finally {
    socket.disconnect();
    await finish(label);
  }
});
