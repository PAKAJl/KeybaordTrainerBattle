const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { io: ioClient } = require('socket.io-client');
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

async function finishRound(label) {
  const res = await api(srv.baseUrl, '/api/rounds/finish', {
    method: 'POST',
    token: adminToken,
    body: { label }
  });
  assert.equal(res.status, 200);
  return res.data;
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('GET /api/texts returns built-in texts when DB is disabled', async () => {
  const res = await api(srv.baseUrl, '/api/texts');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data));
  assert.ok(res.data.length > 0);
  const [text] = res.data;
  assert.equal(typeof text._id, 'string');
  assert.equal(typeof text.title, 'string');
  assert.equal(typeof text.content, 'string');
  assert.ok(['ru', 'en'].includes(text.lang));
  assert.ok(['easy', 'medium', 'hard'].includes(text.level));
});

test('POST /api/users/login validates input and registers on first login', async () => {
  const missing = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias: 'Ann' }
  });
  assert.equal(missing.status, 400);

  const tooLong = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias: 'x'.repeat(25), code: '1234' }
  });
  assert.equal(tooLong.status, 400);

  const alias = uniqueAlias('student');
  const first = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias, code: 'secret-code' }
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.alias, alias);
  assert.equal(typeof first.data.userId, 'string');
  assert.equal(first.data.code, undefined, 'code must not leak in the response');

  const wrongCode = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias, code: 'wrong-code' }
  });
  assert.equal(wrongCode.status, 401);

  const repeat = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias, code: 'secret-code' }
  });
  assert.equal(repeat.status, 200);
  assert.equal(repeat.data.userId, first.data.userId);
});

test('admin login rejects a wrong password and accepts the env password', async () => {
  const wrong = await api(srv.baseUrl, '/api/admin/login', {
    method: 'POST',
    body: { password: 'definitely-wrong' }
  });
  assert.equal(wrong.status, 401);

  const ok = await api(srv.baseUrl, '/api/admin/login', {
    method: 'POST',
    body: { password: ADMIN_PASSWORD }
  });
  assert.equal(ok.status, 200);
  assert.equal(typeof ok.data.token, 'string');
});

test('admin-only endpoints require a valid token', async () => {
  for (const [method, path] of [
    ['GET', '/api/rounds/archive'],
    ['POST', '/api/rounds/start'],
    ['POST', '/api/rounds/finish']
  ]) {
    const noToken = await api(srv.baseUrl, path, { method, body: method === 'POST' ? {} : undefined });
    assert.equal(noToken.status, 401, `${method} ${path} without token`);

    const badToken = await api(srv.baseUrl, path, {
      method,
      token: 'not-a-jwt',
      body: method === 'POST' ? {} : undefined
    });
    assert.equal(badToken.status, 401, `${method} ${path} with bad token`);
  }
});

test('round lifecycle: start is idempotent, finish requires a label and archives the round', async () => {
  const started = await api(srv.baseUrl, '/api/rounds/start', { method: 'POST', token: adminToken });
  assert.equal(started.status, 200);
  assert.equal(started.data.active, true);

  const again = await api(srv.baseUrl, '/api/rounds/start', { method: 'POST', token: adminToken });
  assert.equal(again.status, 200);
  assert.equal(again.data.id, started.data.id);

  const noLabel = await api(srv.baseUrl, '/api/rounds/finish', {
    method: 'POST',
    token: adminToken,
    body: { label: '   ' }
  });
  assert.equal(noLabel.status, 400);

  const label = uniqueAlias('round');
  const finished = await finishRound(label);
  assert.equal(finished.ok, true);
  assert.equal(finished.saved.label, label);
  assert.equal(finished.saved.totalChars, 0);

  const current = await api(srv.baseUrl, '/api/rounds/current');
  assert.equal(current.data.active, false);

  const archive = await api(srv.baseUrl, '/api/rounds/archive', { token: adminToken });
  assert.equal(archive.status, 200);
  assert.ok(archive.data.some((r) => r.label === label));

  const finishAgain = await api(srv.baseUrl, '/api/rounds/finish', {
    method: 'POST',
    token: adminToken,
    body: { label: 'no active round' }
  });
  assert.equal(finishAgain.status, 400);
});

test('socket type events update the active round and use the identity from the student token', async () => {
  const started = await api(srv.baseUrl, '/api/rounds/start', { method: 'POST', token: adminToken });
  assert.equal(started.status, 200);

  const alias = uniqueAlias('SocketAnn');
  const login = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias, code: 'socket-code' }
  });
  assert.equal(login.status, 200);
  assert.equal(typeof login.data.token, 'string');

  const socket = ioClient(srv.baseUrl, {
    transports: ['websocket'],
    forceNew: true,
    auth: { token: login.data.token }
  });
  const anonymous = ioClient(srv.baseUrl, { transports: ['websocket'], forceNew: true });
  try {
    await waitForSocket(socket);
    await waitForSocket(anonymous);

    // Payload tries to spoof another userId and alias; the server must ignore it.
    socket.emit('type', {
      userId: 'spoofed-user-id',
      alias: 'Spoofed Alias',
      chars: 7,
      cpm: 123.6,
      accuracy: 98.2
    });

    // Invalid payloads must not affect the round
    socket.emit('type', null);
    socket.emit('type', { userId: '', alias: 'Ghost', chars: 5 });
    socket.emit('type', { userId: 'spoofed-user-id', alias: 'Spoofed Alias', chars: -10 });

    // A socket without a token must be ignored even with a valid payload
    anonymous.emit('type', {
      userId: 'anonymous-user',
      alias: 'Anonymous',
      chars: 50,
      cpm: 100,
      accuracy: 100
    });

    let state;
    for (let i = 0; i < 40; i += 1) {
      const res = await api(srv.baseUrl, '/api/rounds/current');
      state = res.data;
      if (state.totalChars === 7) break;
      await sleep(25);
    }
    await sleep(100);
    const finalState = (await api(srv.baseUrl, '/api/rounds/current')).data;

    assert.equal(finalState.active, true);
    assert.equal(finalState.totalChars, 7);
    assert.equal(finalState.participants.length, 1);
    assert.equal(finalState.participants[0].userId, login.data.userId);
    assert.equal(finalState.participants[0].alias, alias);
    assert.equal(finalState.participants[0].chars, 7);
    assert.equal(finalState.participants[0].cpm, 124);
    assert.equal(finalState.participants[0].accuracy, 98);
  } finally {
    socket.disconnect();
    anonymous.disconnect();
    await finishRound(uniqueAlias('socket-round'));
  }
});

test('boss battle: admin configures a boss, typing deals damage and the archive keeps boss results', async () => {
  const unauth = await api(srv.baseUrl, '/api/rounds/bosses');
  assert.equal(unauth.status, 401);

  const bosses = await api(srv.baseUrl, '/api/rounds/bosses', { token: adminToken });
  assert.equal(bosses.status, 200);
  assert.ok(bosses.data.some((b) => b.file === 'slime.svg'));

  const invalidName = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss: { name: '', image: 'slime.svg', maxHp: 1000, regen: 0 } }
  });
  assert.equal(invalidName.status, 400);

  const invalidImage = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss: { name: 'Слайм', image: '../server/app.js', maxHp: 1000, regen: 0 } }
  });
  assert.equal(invalidImage.status, 400);

  const started = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss: { name: 'Тестовый слайм', image: 'slime.svg', maxHp: 100000, regen: 0 } }
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.active, true);
  assert.equal(started.data.boss.name, 'Тестовый слайм');
  assert.equal(started.data.boss.image, '/public/bosses/slime.svg');
  assert.equal(started.data.boss.hp, 100000);

  const alias = uniqueAlias('BossAnn');
  const login = await api(srv.baseUrl, '/api/users/login', {
    method: 'POST',
    body: { alias, code: 'boss-code' }
  });
  assert.equal(login.status, 200);

  const socket = ioClient(srv.baseUrl, {
    transports: ['websocket'],
    forceNew: true,
    auth: { token: login.data.token }
  });
  const hitEvents = [];
  socket.on('boss:hit', (payload) => hitEvents.push(payload));
  const label = uniqueAlias('boss-round');
  try {
    await waitForSocket(socket);
    socket.emit('type', {
      userId: 'spoofed-user-id',
      alias: 'Spoofed Alias',
      chars: 7,
      cpm: 150,
      accuracy: 96,
      streak: 7
    });

    let state;
    for (let i = 0; i < 40; i += 1) {
      state = (await api(srv.baseUrl, '/api/rounds/current')).data;
      if (state.totalChars === 7) break;
      await sleep(25);
    }
    await sleep(100);
    state = (await api(srv.baseUrl, '/api/rounds/current')).data;

    assert.equal(state.active, true);
    assert.equal(state.totalChars, 7);
    assert.ok(state.totalDamage > 0);
    assert.equal(state.totalDamage, Math.round((100000 - state.boss.hp) * 10) / 10);
    assert.equal(state.participants.length, 1);
    assert.equal(state.participants[0].userId, login.data.userId);
    assert.equal(state.participants[0].alias, alias);
    assert.equal(state.participants[0].damage, state.totalDamage);
    assert.equal(state.participants[0].share, 100);
    assert.ok(Array.isArray(state.participants[0].items));

    assert.ok(hitEvents.length >= 1);
    const hit = hitEvents[hitEvents.length - 1];
    assert.equal(hit.userId, login.data.userId);
    assert.equal(hit.alias, alias);
    assert.ok(hit.damage > 0);
    assert.equal(hit.defeated, false);
  } finally {
    socket.disconnect();
  }

  const finalState = (await api(srv.baseUrl, '/api/rounds/current')).data;
  const finished = await finishRound(label);
  assert.equal(finished.ok, true);
  assert.equal(finished.saved.totalChars, 7);
  assert.equal(finished.saved.totalDamage, finalState.totalDamage);
  assert.equal(finished.saved.boss.name, 'Тестовый слайм');
  assert.equal(finished.saved.boss.defeated, false);
  assert.equal(finished.saved.participants[0].alias, alias);
  assert.equal(finished.saved.participants[0].damage, finalState.totalDamage);

  const archive = await api(srv.baseUrl, '/api/rounds/archive', { token: adminToken });
  assert.equal(archive.status, 200);
  const saved = archive.data.find((r) => r.label === label);
  assert.ok(saved);
  assert.equal(saved.boss.name, 'Тестовый слайм');
  assert.equal(saved.totalDamage, finalState.totalDamage);
});
