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

async function startRound(boss = BOSS) {
  const res = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss }
  });
  assert.equal(res.status, 200, `start failed: ${JSON.stringify(res.data)}`);
  return res.data;
}

async function finishRound(label, extra = {}) {
  const res = await api(srv.baseUrl, '/api/rounds/finish', {
    method: 'POST',
    token: adminToken,
    body: { label, ...extra }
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
    ['GET', '/api/rounds/bosses'],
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

test('GET /api/rounds/bosses lists available boss images', async () => {
  const res = await api(srv.baseUrl, '/api/rounds/bosses', { token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data));
  const files = res.data.map((b) => b.file);
  assert.ok(files.includes('dragon.svg'));
  assert.ok(files.includes('robot.svg'));
  assert.ok(files.includes('slime.svg'));
});

test('round start validates the boss config', async () => {
  const noBoss = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: {}
  });
  assert.equal(noBoss.status, 400);
  assert.match(noBoss.data.error, /Укажите имя босса/);

  const badImage = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss: { ...BOSS, image: 'not-a-boss.svg' } }
  });
  assert.equal(badImage.status, 400);
  assert.match(badImage.data.error, /Выберите картинку босса/);

  const badHp = await api(srv.baseUrl, '/api/rounds/start', {
    method: 'POST',
    token: adminToken,
    body: { boss: { ...BOSS, maxHp: 0 } }
  });
  assert.equal(badHp.status, 400);
});

test('round lifecycle: start is idempotent, finish requires a label and archives the round', async () => {
  const started = await startRound();
  assert.equal(started.active, true);
  assert.equal(started.status, 'active');
  assert.equal(started.boss.name, 'Дракон');
  assert.equal(started.boss.hp, 100000);

  const again = await startRound({ ...BOSS, name: 'Другой' });
  assert.equal(again.id, started.id);
  assert.equal(again.boss.name, 'Дракон');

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
  assert.equal(finished.saved.totalDamage, 0);
  assert.equal(finished.saved.boss.name, 'Дракон');

  const current = await api(srv.baseUrl, '/api/rounds/current');
  assert.equal(current.data.active, false);
  assert.equal(current.data.boss, null);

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

test('finish with save:false discards the round without archiving it', async () => {
  const started = await startRound();
  assert.equal(started.active, true);

  const before = (await api(srv.baseUrl, '/api/rounds/archive', { token: adminToken })).data.length;

  const discarded = await api(srv.baseUrl, '/api/rounds/finish', {
    method: 'POST',
    token: adminToken,
    body: { save: false }
  });
  assert.equal(discarded.status, 200);
  assert.deepEqual(discarded.data, { ok: true, saved: null, discarded: true });

  const current = await api(srv.baseUrl, '/api/rounds/current');
  assert.equal(current.data.active, false);

  const after = (await api(srv.baseUrl, '/api/rounds/archive', { token: adminToken })).data.length;
  assert.equal(after, before, 'discarded round must not be archived');
});

test('socket type events update the active boss round and use the identity from the student token', async () => {
  const started = await startRound();
  assert.equal(started.active, true);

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
      accuracy: 98.2,
      streak: 3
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
    const player = finalState.participants[0];
    assert.equal(player.userId, login.data.userId);
    assert.equal(player.alias, alias);
    assert.equal(player.chars, 7);
    assert.equal(player.cpm, 124);
    assert.equal(player.accuracy, 98);
    assert.equal(player.streak, 3);
    assert.ok(player.damage > 0, 'hit must deal damage');
    assert.equal(finalState.totalDamage, player.damage);
    assert.equal(finalState.boss.hp, Math.round((100000 - player.damage) * 10) / 10);
    assert.equal(player.share, 100);
  } finally {
    socket.disconnect();
    anonymous.disconnect();
    await finishRound(uniqueAlias('socket-round'));
  }
});
