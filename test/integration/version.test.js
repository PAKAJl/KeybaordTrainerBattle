const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const pkg = require('../../package.json');
const { startTestServer, api } = require('../../test-utils/server');

let srv;

before(async () => {
  srv = await startTestServer();
});

after(async () => {
  await srv.close();
});

test('GET /api/version is public and returns the package version', async () => {
  const res = await api(srv.baseUrl, '/api/version');
  assert.equal(res.status, 200);
  assert.equal(res.data.name, pkg.name);
  assert.equal(res.data.version, pkg.version);
  assert.ok('commit' in res.data);
});

test('every HTTP response carries the X-App-Version header', async () => {
  const res = await fetch(`${srv.baseUrl}/api/version`);
  assert.equal(res.headers.get('x-app-version'), pkg.version);
  const html = await fetch(`${srv.baseUrl}/user/`);
  assert.equal(html.status, 200);
  assert.equal(html.headers.get('x-app-version'), pkg.version);
});
