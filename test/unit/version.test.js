const { test } = require('node:test');
const assert = require('node:assert/strict');
const pkg = require('../../package.json');
const { APP_VERSION, APP_NAME, getVersionInfo, versionString } = require('../../server/version');

test('version info is sourced from package.json and exposes a commit field', () => {
  const info = getVersionInfo();
  assert.equal(info.name, pkg.name);
  assert.equal(info.version, pkg.version);
  assert.equal(APP_NAME, pkg.name);
  assert.equal(APP_VERSION, pkg.version);
  assert.ok(/^\d+\.\d+\.\d+$/.test(info.version));
  assert.ok(info.commit === null || /^[0-9a-f]{7,12}$/i.test(info.commit));
  assert.match(versionString(), new RegExp(`^v${info.version.replace(/\./g, '\\.')}`));
});

test('APP_COMMIT env overrides the detected commit hash', () => {
  const previous = process.env.APP_COMMIT;
  process.env.APP_COMMIT = 'abc1234';
  try {
    assert.equal(getVersionInfo().commit, 'abc1234');
  } finally {
    if (previous === undefined) delete process.env.APP_COMMIT;
    else process.env.APP_COMMIT = previous;
  }
});

test('front-end formatVersion renders version and optional commit', async () => {
  const { formatVersion } = await import('../../public/lib/version.mjs');
  assert.equal(formatVersion({ version: '1.2.3', commit: 'abc1234' }), 'v1.2.3 (abc1234)');
  assert.equal(formatVersion({ version: '1.2.3', commit: null }), 'v1.2.3');
  assert.equal(formatVersion(null), '—');
});
