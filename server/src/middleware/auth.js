import { getDb, nowIso } from '../db/connection.js';
import { sha256Bytes, verifySessionJwt } from '../services/tokenService.js';
import { AppError } from '../utils/errors.js';

function extractBearer(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function loadSessionUser(rawJwt) {
  if (!rawJwt) return null;
  let payload;
  try {
    payload = verifySessionJwt(rawJwt);
  } catch {
    return null;
  }
  if (!payload?.sid || !payload?.sub) return null;

  const db = getDb();
  const sessionKey = sha256Bytes(payload.sid);
  const row = db
    .prepare(
      `SELECT s.expires_at, s.revoked_at,
              a.account_id, a.email, a.display_name, a.phone, a.default_address, a.role, a.status, a.created_at
       FROM account_session s
       JOIN account a ON a.account_id = s.account_id
       WHERE s.session_key = ?`
    )
    .get(sessionKey);

  if (!row) return null;
  if (row.revoked_at !== null) return null;
  if (row.expires_at <= nowIso()) return null;
  if (row.status !== 'Active') return null;

  return {
    sessionId: payload.sid,
    sessionKey,
    account_id: Number(row.account_id),
    email: row.email,
    display_name: row.display_name,
    phone: row.phone || '',
    default_address: row.default_address || '',
    role: row.role,
    status: row.status,
    created_at: row.created_at,
  };
}

export function optionalAuth(req, _res, next) {
  req.user = loadSessionUser(extractBearer(req));
  next();
}

export function requireAuth(req, _res, next) {
  const user = loadSessionUser(extractBearer(req));
  if (!user) {
    return next(new AppError(401, 'Your session has expired or is invalid. Please sign in.', 'UNAUTHORIZED'));
  }
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== 'Administrator') {
      return next(new AppError(403, 'Administrator permission is required for this action.', 'FORBIDDEN'));
    }
    next();
  });
}

export function requireCustomer(req, res, next) {
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== 'Customer') {
      return next(new AppError(403, 'Customer account required for shopping cart and checkout actions.', 'FORBIDDEN'));
    }
    next();
  });
}
