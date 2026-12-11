import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb, withTransaction, nowIso } from '../db/connection.js';
import { logAudit } from '../services/auditService.js';
import { AppError } from '../utils/errors.js';

const updateAccessSchema = z.object({
  role: z.enum(['Customer', 'Administrator']).optional(),
  status: z.enum(['Pending', 'Active', 'Disabled']).optional(),
});

const createAdminSchema = z.object({
  display_name: z.string().trim().min(2, 'Full name is required.').max(100),
  email: z.string().trim().email('Valid email address required.').max(254),
  password: z.string().min(8, 'Temporary password must be at least 8 characters.').max(128),
  role: z.enum(['Administrator', 'Customer']).default('Administrator'),
});

/**
 * A5 List all accounts with active session counts & active admin count
 */
export async function listAccounts(_req, res) {
  const db = getDb();
  const now = nowIso();
  const rows = db
    .prepare(
      `SELECT a.account_id, a.email, a.display_name, a.phone, a.role, a.status, a.created_at,
              (SELECT COUNT(*) FROM account_session s
               WHERE s.account_id = a.account_id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
       FROM account a
       ORDER BY CASE WHEN a.role = 'Administrator' THEN 0 ELSE 1 END, a.account_id ASC`
    )
    .all(now);

  const activeAdminCount = rows.filter((r) => r.role === 'Administrator' && r.status === 'Active').length;
  const accounts = rows.map((r) => ({
    account_id: Number(r.account_id),
    email: r.email,
    display_name: r.display_name,
    phone: r.phone || '',
    role: r.role,
    status: r.status,
    created_at: r.created_at,
    active_sessions: Number(r.active_sessions),
    is_last_active_admin:
      r.role === 'Administrator' && r.status === 'Active' && activeAdminCount <= 1,
  }));

  res.json({ accounts, activeAdminCount });
}

/**
 * A5 Update role or status (protects the LAST active Administrator; revokes affected sessions!)
 */
export async function updateAccountAccess(req, res) {
  const accountId = Number(req.params.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    throw new AppError(400, 'Invalid account ID.');
  }
  const parsed = updateAccessSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }

  const updated = withTransaction((db) => {
    const target = db.prepare('SELECT * FROM account WHERE account_id = ?').get(accountId);
    if (!target) throw new AppError(404, 'Account not found.');

    const nextRole = parsed.data.role ?? target.role;
    const nextStatus = parsed.data.status ?? target.status;

    const wasActiveAdmin = target.role === 'Administrator' && target.status === 'Active';
    const willBeActiveAdmin = nextRole === 'Administrator' && nextStatus === 'Active';

    if (wasActiveAdmin && !willBeActiveAdmin) {
      const cntRow = db
        .prepare(`SELECT COUNT(*) AS cnt FROM account WHERE role = 'Administrator' AND status = 'Active'`)
        .get();
      if (Number(cntRow.cnt) <= 1) {
        throw new AppError(
          409,
          'System safeguard: cannot disable or demote the last active Administrator account.',
          'LAST_ACTIVE_ADMIN'
        );
      }
    }

    if (nextRole === target.role && nextStatus === target.status) {
      return { account: target, revokedSessions: 0 };
    }

    db.prepare('UPDATE account SET role = ?, status = ? WHERE account_id = ?').run(
      nextRole,
      nextStatus,
      accountId
    );

    // Postcondition A5: affected sessions end immediately!
    const rev = db
      .prepare('UPDATE account_session SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL')
      .run(nowIso(), accountId);

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'AccountAccessChanged',
      sourceRef: `ACCOUNT:${accountId}`,
      oldValue: { role: target.role, status: target.status },
      newValue: { role: nextRole, status: nextStatus, revokedSessions: Number(rev.changes) },
    });

    const fresh = db
      .prepare('SELECT account_id, email, display_name, phone, role, status, created_at FROM account WHERE account_id = ?')
      .get(accountId);
    return { account: fresh, revokedSessions: Number(rev.changes) };
  });

  res.json({
    account: updated.account,
    revokedSessions: updated.revokedSessions,
    message: `Updated ${updated.account.email} to ${updated.account.role} (${updated.account.status}). ${
      updated.revokedSessions > 0 ? `Revoked ${updated.revokedSessions} active session(s).` : ''
    }`.trim(),
  });
}

/**
 * A5 Invite / create a new account directly (matches "+ Invite Administrator" button)
 */
export async function createAccount(req, res) {
  const parsed = createAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const email = parsed.data.email.toLowerCase();
  const { display_name, password, role } = parsed.data;

  const account = withTransaction((db) => {
    const dup = db.prepare('SELECT account_id FROM account WHERE email = ?').get(email);
    if (dup) {
      throw new AppError(409, `An account with email "${email}" already exists.`, 'EMAIL_EXISTS');
    }
    const hash = bcrypt.hashSync(password, 10);
    const id = Number(
      db
        .prepare(
          `INSERT INTO account (email, password_hash, display_name, role, status, created_at)
           VALUES (?, ?, ?, ?, 'Active', ?)`
        )
        .run(email, hash, display_name, role, nowIso()).lastInsertRowid
    );
    logAudit(db, {
      actorId: req.user.account_id,
      action: 'AccountCreatedByAdmin',
      sourceRef: `ACCOUNT:${id}`,
      newValue: { email, role, status: 'Active' },
    });
    return db
      .prepare('SELECT account_id, email, display_name, phone, role, status, created_at FROM account WHERE account_id = ?')
      .get(id);
  });

  res.status(201).json({
    account,
    message: `Created active ${role} account for ${email}.`,
  });
}
