// Test helper: starts the real Express + Socket.IO server without MongoDB.
// Memory fallbacks are used because dbUri is empty.

process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'test-admin-password';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
// Keep test output quiet: silence logs unless a test overrides LOG_LEVEL.
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';

const { createServer } = require('../server/app');

async function startTestServer() {
  const instance = createServer({
    port: 0,
    host: '127.0.0.1',
    dbUri: '',
    autoSeed: false,
    quiet: true,
    lanIp: '127.0.0.1'
  });
  const address = await instance.start();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function close() {
    await instance.stop();
  }

  return { ...instance, baseUrl, port: address.port, close };
}

async function api(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  return { status: res.status, data };
}

let seq = 0;
function uniqueAlias(prefix = 'user') {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq}`;
}

module.exports = { startTestServer, api, uniqueAlias };
