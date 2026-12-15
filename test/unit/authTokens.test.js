process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-jwt-secret';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const {
  signAdminToken,
  verifyAdmin,
  signUserToken,
  verifyUserToken,
  verifyUser
} = require('../../server/middleware/auth');

const SECRET = process.env.JWT_SECRET;

function fakeRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
  return res;
}

test('signUserToken / verifyUserToken round-trip identity', () => {
  const token = signUserToken({ _id: 'mem-42', alias: 'Аня' });
  assert.equal(typeof token, 'string');
  assert.deepEqual(verifyUserToken(token), { userId: 'mem-42', alias: 'Аня' });
});

test('verifyUserToken rejects missing, malformed, tampered and expired tokens', () => {
  assert.equal(verifyUserToken(undefined), null);
  assert.equal(verifyUserToken(null), null);
  assert.equal(verifyUserToken(''), null);
  assert.equal(verifyUserToken(123), null);
  assert.equal(verifyUserToken('not-a-jwt'), null);

  const token = signUserToken({ _id: 'u1', alias: 'Ann' });
  assert.equal(verifyUserToken(`${token}x`), null);

  const expired = jwt.sign({ role: 'user', alias: 'Ann' }, SECRET, { subject: 'u1', expiresIn: '-1s' });
  assert.equal(verifyUserToken(expired), null);

  const wrongSecret = jwt.sign({ role: 'user', alias: 'Ann' }, 'some-other-secret', {
    subject: 'u1',
    expiresIn: '1h'
  });
  assert.equal(verifyUserToken(wrongSecret), null);
});

test('user and admin tokens are not interchangeable', () => {
  const adminToken = signAdminToken();
  assert.equal(verifyUserToken(adminToken), null);

  const userToken = signUserToken({ _id: 'u1', alias: 'Ann' });

  // verifyAdmin must reject a student token
  let adminNextCalled = false;
  const res = fakeRes();
  verifyAdmin({ headers: { authorization: `Bearer ${userToken}` } }, res, () => {
    adminNextCalled = true;
  });
  assert.equal(adminNextCalled, false);
  assert.equal(res.statusCode, 401);

  // verifyUser must reject an admin token
  let userNextCalled = false;
  const res2 = fakeRes();
  verifyUser({ headers: { authorization: `Bearer ${adminToken}` } }, res2, () => {
    userNextCalled = true;
  });
  assert.equal(userNextCalled, false);
  assert.equal(res2.statusCode, 401);
  assert.equal(res2.body.code, 'invalid_token');
});

test('verifyUserToken requires a non-empty subject and defaults a missing alias', () => {
  const noSubject = jwt.sign({ role: 'user', alias: 'Ann' }, SECRET, { expiresIn: '1h' });
  assert.equal(verifyUserToken(noSubject), null);

  const noAlias = jwt.sign({ role: 'user' }, SECRET, { subject: 'u1', expiresIn: '1h' });
  assert.deepEqual(verifyUserToken(noAlias), { userId: 'u1', alias: '' });
});

test('verifyUser middleware: 401 auth_required without token', () => {
  let nextCalled = false;
  const res = fakeRes();
  verifyUser({ headers: {} }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'Unauthorized', code: 'auth_required' });
});

test('verifyUser middleware: 401 invalid_token for bad token', () => {
  let nextCalled = false;
  const res = fakeRes();
  verifyUser({ headers: { authorization: 'Bearer nope' } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'Invalid or expired token', code: 'invalid_token' });
});

test('verifyUser middleware: valid token sets req.user and calls next', () => {
  const token = signUserToken({ _id: 'u7', alias: 'Иван' });
  const req = { headers: { authorization: `Bearer ${token}` } };
  let nextCalled = false;
  verifyUser(req, fakeRes(), () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.deepEqual(req.user, { userId: 'u7', alias: 'Иван' });
});
