// Central application version info.
// Source of truth: package.json "version". Commit hash is read from APP_COMMIT
// (set by CI/Docker builds) or from the local git checkout when available.
const path = require('path');
const { execFileSync } = require('child_process');
const pkg = require('../package.json');

const APP_VERSION = String(pkg.version || '0.0.0');
const APP_NAME = String(pkg.name || 'keyboard-trainer');
let cachedCommit;

function resolveCommit() {
  if (process.env.APP_COMMIT) return String(process.env.APP_COMMIT).trim().slice(0, 12) || null;
  if (cachedCommit !== undefined) return cachedCommit;
  try {
    cachedCommit =
      execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
        cwd: path.join(__dirname, '..'),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      }).trim() || null;
  } catch {
    cachedCommit = null;
  }
  return cachedCommit;
}

function getVersionInfo() {
  return {
    name: APP_NAME,
    version: APP_VERSION,
    commit: resolveCommit()
  };
}

function versionString() {
  const info = getVersionInfo();
  return info.commit ? `v${info.version} (${info.commit})` : `v${info.version}`;
}

module.exports = { APP_VERSION, APP_NAME, getVersionInfo, versionString, resolveCommit };
