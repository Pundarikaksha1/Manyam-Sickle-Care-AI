import crypto from 'node:crypto';

const SESSION_TTL_MS = Number(process.env.MANYAM_SESSION_TTL_HOURS || 8) * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 310_000;
const MAX_BODY_BYTES = 4096;

function hashPassword(password, saltHex = null) {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const dk = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256');
  return `${salt.toString('hex')}$${dk.toString('hex')}`;
}

function verifyPassword(password, storedHash) {
  try {
    const [saltHex, expectedHex] = storedHash.split('$', 2);
    if (!saltHex || !expectedHex) return false;
    const candidate = hashPassword(password, saltHex);
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(storedHash, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

const SEED_ACCOUNTS = [
  ['USR-ADMIN-001', 'admin@ytc', 'Admin@ytc', 'admin', 'Administrator', 'ADM-001'],
  ['USR-DOC-001', 'doctor@ytc', 'Doctor@ytc', 'doctor', 'Doctor', 'DOC-001'],
  ['USR-LAB-001', 'laboratory@ytc', 'Laboratoy@ytc', 'lab', 'Lab Technician', 'LAB-001'],
  ['USR-ASHA-001', 'ashaworker@ytc', 'Ashaworker@ytc', 'asha', 'ASHA Worker', 'ASHA-001'],
  ['USR-PHC-001', 'phcmedicalofficer@ytc', 'Phcmedicalofficer@ytc', 'phc', 'PHC Medical Officer', 'PHC-001'],
];

const USERS = new Map(
  SEED_ACCOUNTS.map(([user_id, username, password, role, full_name, staff_id]) => [
    username.toLowerCase(),
    { user_id, username, passwordHash: hashPassword(password), role, full_name, staff_id },
  ]),
);

const SESSIONS = new Map();

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [tokenHash, entry] of SESSIONS) {
    if (entry.expiresAt <= now) SESSIONS.delete(tokenHash);
  }
}

function publicUser(u) {
  return {
    user_id: u.user_id,
    username: u.username,
    role: u.role,
    full_name: u.full_name,
    staff_id: u.staff_id,
  };
}

function extractBearer(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : '';
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('Request body too large'), { status: 413 });
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

export function authApiMiddleware() {
  return async (req, res, next) => {
    const pathname = (req.url || '').split('?', 1)[0];
    if (!pathname.startsWith('/api/v1/auth/')) return next();

    pruneExpiredSessions();

    if (pathname === '/api/v1/auth/login' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const user = USERS.get(username);
        if (!user || !verifyPassword(password, user.passwordHash)) {
          return sendJson(res, 401, { detail: 'Invalid username or password' });
        }
        const token = crypto.randomBytes(32).toString('base64url');
        const expiresAtMs = Date.now() + SESSION_TTL_MS;
        SESSIONS.set(hashToken(token), { user: publicUser(user), expiresAt: expiresAtMs });
        return sendJson(res, 200, {
          token,
          expires_at: new Date(expiresAtMs).toISOString(),
          user: publicUser(user),
        });
      } catch (err) {
        return sendJson(res, err?.status || 400, { detail: err?.message || 'Invalid login request' });
      }
    }

    if (pathname === '/api/v1/auth/me' && req.method === 'GET') {
      const token = extractBearer(req.headers.authorization);
      const entry = token ? SESSIONS.get(hashToken(token)) : null;
      if (!entry || entry.expiresAt <= Date.now()) {
        return sendJson(res, 401, { detail: 'Invalid or expired session' });
      }
      return sendJson(res, 200, { user: entry.user });
    }

    if (pathname === '/api/v1/auth/logout' && req.method === 'POST') {
      const token = extractBearer(req.headers.authorization);
      const loggedOut = token ? SESSIONS.delete(hashToken(token)) : false;
      return sendJson(res, 200, { logged_out: loggedOut });
    }

    return sendJson(res, 404, { detail: 'Not found' });
  };
}
