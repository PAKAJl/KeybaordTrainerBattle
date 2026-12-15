const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || process.env.ADMIN_PASSWORD || 'keyboard-trainer-dev-secret';

function signAdminToken() {
  return jwt.sign({ role: 'admin' }, SECRET, { expiresIn: '12h' });
}

function verifyAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const payload = jwt.verify(token, SECRET);
    if (payload.role !== 'admin') throw new Error('wrong role');
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// ---- Student tokens ----

// Issues a long-lived token that identifies the student on REST and Socket.IO.
function signUserToken(user) {
  return jwt.sign({ role: 'user', alias: user.alias }, SECRET, {
    expiresIn: '30d',
    subject: String(user._id)
  });
}

// Returns { userId, alias } for a valid student token, otherwise null.
function verifyUserToken(token) {
  if (typeof token !== 'string' || !token) return null;
  try {
    const payload = jwt.verify(token, SECRET);
    if (!payload || payload.role !== 'user') return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    return { userId: payload.sub, alias: typeof payload.alias === 'string' ? payload.alias : '' };
  } catch {
    return null;
  }
}

function verifyUser(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized', code: 'auth_required' });
  }
  const user = verifyUserToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Invalid or expired token', code: 'invalid_token' });
  }
  req.user = user;
  next();
}

module.exports = {
  signAdminToken,
  verifyAdmin,
  signUserToken,
  verifyUserToken,
  verifyUser
};
