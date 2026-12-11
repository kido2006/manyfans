import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb, withTransaction, nowIso, addHoursIso } from '../db/connection.js';
import { generateRawToken, sha256Bytes, signSessionJwt } from '../services/tokenService.js';
import { sendEmail } from '../services/emailService.js';
import { logAudit } from '../services/auditService.js';
import { AppError } from '../utils/errors.js';

const registerSchema = z.object({
  display_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const emailOnlySchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
});

const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Invalid reset link.'),
  password: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

const profileSchema = z.object({
  display_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
  phone: z
    .string()
    .trim()
    .max(25)
    .refine((v) => v === '' || /^[0-9+\-.\s()]{7,25}$/.test(v), 'Please enter a valid phone number.'),
  default_address: z.string().trim().max(350),
});

function issueVerificationToken(db, accountId) {
  const now = nowIso();
  // Invalidate prior unused verification tokens for this account
  db.prepare(
    `UPDATE account_token SET used_at = ?
     WHERE account_id = ? AND purpose = 'VerifyEmail' AND used_at IS NULL`
  ).run(now, accountId);

  const rawToken = generateRawToken(32);
  const hash = sha256Bytes(rawToken);
  const expiresAt = addHoursIso(24);
  db.prepare(
    `INSERT INTO account_token (token_hash, account_id, purpose, expires_at, used_at)
     VALUES (?, ?, 'VerifyEmail', ?, NULL)`
  ).run(hash, accountId, expiresAt);

  return { rawToken, expiresAt };
}

function publicAccount(row) {
  return {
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

/**
 * U1 Register + S1 Send verification email (C_RegistrationControl.register)
 */
export async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR', parsed.error.issues);
  }
  const email = parsed.data.email.toLowerCase();
  const { display_name, password } = parsed.data;

  const { accountId, rawToken } = withTransaction((db) => {
    const existing = db.prepare('SELECT account_id FROM account WHERE email = ?').get(email);
    if (existing) {
      throw new AppError(409, 'An account with this email address already exists.', 'EMAIL_EXISTS');
    }
    const hash = bcrypt.hashSync(password, 10);
    const id = Number(
      db
        .prepare(
          `INSERT INTO account (email, password_hash, display_name, phone, default_address, role, status, created_at)
           VALUES (?, ?, ?, NULL, NULL, 'Customer', 'Pending', ?)`
        )
        .run(email, hash, display_name, nowIso()).lastInsertRowid
    );
    const tok = issueVerificationToken(db, id);
    logAudit(db, {
      actorId: id,
      action: 'AccountRegistered',
      sourceRef: `ACCOUNT:${id}`,
      newValue: { email, role: 'Customer', status: 'Pending' },
    });
    return { accountId: id, rawToken: tok.rawToken };
  });

  const actionUrl = `/verify-email?token=${encodeURIComponent(rawToken)}`;
  const emailResult = await sendEmail({
    to: email,
    subject: 'Verify your ManyFans account email',
    purpose: 'VerifyEmail',
    actionUrl,
    text: `Hello ${display_name},\n\nOpen this single-use link within 24 hours to activate your ManyFans account:\n${config.clientUrl}${actionUrl}\n`,
  });

  if (!emailResult.accepted) {
    return res.status(201).json({
      account_id: accountId,
      email,
      status: 'Pending',
      emailSent: false,
      canRetry: true,
      message:
        'Your account was saved as Pending, but the verification email could not be sent. You can retry sending it now.',
      error: emailResult.error,
    });
  }

  res.status(201).json({
    account_id: accountId,
    email,
    status: 'Pending',
    emailSent: true,
    canRetry: false,
    message: `Verification link sent to ${email}. Please check your inbox (or Dev Email Inbox).`,
    ...(config.enableDevSandbox ? { devVerifyUrl: actionUrl } : {}),
  });
}

/**
 * U1 Retry / S1 Resend verification email (C_RegistrationControl.resendVerificationEmail)
 */
export async function resendVerificationEmail(req, res) {
  const parsed = emailOnlySchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const email = parsed.data.email.toLowerCase();
  const db = getDb();
  const acc = db
    .prepare('SELECT account_id, display_name, email, status FROM account WHERE email = ?')
    .get(email);

  if (!acc || acc.status !== 'Pending') {
    // Avoid disclosing unrelated accounts; helpful message if already active
    if (acc && acc.status === 'Active') {
      return res.json({
        emailSent: false,
        alreadyActive: true,
        message: 'This account is already verified and active. You can sign in directly.',
      });
    }
    return res.json({
      emailSent: true,
      message: 'If a pending registration matches that email, a fresh verification link has been sent.',
    });
  }

  const { rawToken } = withTransaction((tx) => issueVerificationToken(tx, Number(acc.account_id)));
  const actionUrl = `/verify-email?token=${encodeURIComponent(rawToken)}`;
  const emailResult = await sendEmail({
    to: acc.email,
    subject: 'Your new ManyFans verification link',
    purpose: 'VerifyEmail',
    actionUrl,
    text: `Hello ${acc.display_name},\n\nHere is your replacement single-use verification link (valid 24 hours):\n${config.clientUrl}${actionUrl}\n`,
  });

  if (!emailResult.accepted) {
    return res.status(503).json({
      emailSent: false,
      canRetry: true,
      message: 'Email delivery failed again. Your account remains pending — please retry shortly.',
      error: emailResult.error,
    });
  }

  res.json({
    emailSent: true,
    message: `A new verification link was sent to ${acc.email}.`,
    ...(config.enableDevSandbox ? { devVerifyUrl: actionUrl } : {}),
  });
}

/**
 * U1 Activate account via verification token (C_RegistrationControl.activateAccount)
 */
export async function verifyEmail(req, res) {
  const token = String(req.body?.token || req.query?.token || '').trim();
  if (!token) {
    throw new AppError(400, 'Verification link token is missing.', 'INVALID_TOKEN');
  }

  const hash = sha256Bytes(token);
  const now = nowIso();

  const result = withTransaction((db) => {
    const row = db
      .prepare(
        `SELECT t.account_id, t.expires_at, t.used_at, a.email, a.status
         FROM account_token t
         JOIN account a ON a.account_id = t.account_id
         WHERE t.token_hash = ? AND t.purpose = 'VerifyEmail'`
      )
      .get(hash);

    if (!row) {
      throw new AppError(400, 'This verification link is invalid.', 'INVALID_TOKEN');
    }
    if (row.used_at !== null) {
      throw new AppError(400, 'This verification link has already been used.', 'TOKEN_USED', {
        email: row.email,
        alreadyActive: row.status === 'Active',
      });
    }
    if (row.expires_at <= now) {
      throw new AppError(400, 'This verification link has expired. Request a new link below.', 'TOKEN_EXPIRED', {
        email: row.email,
      });
    }
    if (row.status === 'Disabled') {
      throw new AppError(403, 'This account has been disabled by an administrator.', 'ACCOUNT_DISABLED');
    }

    db.prepare('UPDATE account_token SET used_at = ? WHERE token_hash = ?').run(now, hash);
    db.prepare(`UPDATE account SET status = 'Active' WHERE account_id = ?`).run(row.account_id);
    logAudit(db, {
      actorId: Number(row.account_id),
      action: 'EmailVerified',
      sourceRef: `ACCOUNT:${row.account_id}`,
      oldValue: { status: row.status },
      newValue: { status: 'Active' },
    });
    return { email: row.email };
  });

  res.json({
    verified: true,
    email: result.email,
    message: 'Your account is active. Sign in with the email and password you used to register.',
  });
}

/**
 * U2 Log in (C_LoginControl.authenticate)
 */
export async function login(req, res) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const email = parsed.data.email.toLowerCase();
  const { password } = parsed.data;

  const db = getDb();
  const acc = db.prepare('SELECT * FROM account WHERE email = ?').get(email);
  if (!acc || !bcrypt.compareSync(password, acc.password_hash)) {
    throw new AppError(401, 'Invalid email address or password.', 'INVALID_CREDENTIALS');
  }
  if (acc.status === 'Pending') {
    throw new AppError(
      403,
      'Your account is pending email verification. Please verify your email or request a new link.',
      'ACCOUNT_PENDING',
      { email: acc.email }
    );
  }
  if (acc.status !== 'Active') {
    throw new AppError(
      403,
      'Your account is currently disabled. Please contact store support.',
      'ACCOUNT_DISABLED'
    );
  }

  const rawSid = generateRawToken(32);
  const sessionKey = sha256Bytes(rawSid);
  const ttlHours = config.sessionTtlHours;
  const expiresAt = addHoursIso(ttlHours);

  db.prepare(
    `INSERT INTO account_session (session_key, account_id, expires_at, revoked_at)
     VALUES (?, ?, ?, NULL)`
  ).run(sessionKey, acc.account_id, expiresAt);

  const token = signSessionJwt(
    { sub: Number(acc.account_id), role: acc.role, sid: rawSid },
    ttlHours * 3600
  );

  res.json({
    token,
    expiresAt,
    user: publicAccount(acc),
    redirectTo: acc.role === 'Administrator' ? '/admin/products' : '/',
  });
}

/**
 * U3 Log out (C_LogoutControl.logout)
 */
export async function logout(req, res) {
  if (req.user?.sessionKey) {
    const db = getDb();
    db.prepare('UPDATE account_session SET revoked_at = ? WHERE session_key = ?').run(
      nowIso(),
      req.user.sessionKey
    );
  }
  res.json({ loggedOut: true });
}

export async function me(req, res) {
  res.json({ user: publicAccount(req.user) });
}

/**
 * U4 Reset password — Step 1: Request reset link (C_PasswordResetControl.requestReset)
 * Always returns generic acknowledgement for unknown emails (Rule 2a).
 */
export async function requestPasswordReset(req, res) {
  const parsed = emailOnlySchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const email = parsed.data.email.toLowerCase();
  const db = getDb();
  const acc = db
    .prepare('SELECT account_id, display_name, email, status FROM account WHERE email = ?')
    .get(email);

  let devResetUrl;
  if (acc && acc.status === 'Active') {
    const rawToken = withTransaction((tx) => {
      tx.prepare(
        `UPDATE account_token SET used_at = ?
         WHERE account_id = ? AND purpose = 'ResetPassword' AND used_at IS NULL`
      ).run(nowIso(), acc.account_id);
      const tok = generateRawToken(32);
      tx.prepare(
        `INSERT INTO account_token (token_hash, account_id, purpose, expires_at, used_at)
         VALUES (?, ?, 'ResetPassword', ?, NULL)`
      ).run(sha256Bytes(tok), acc.account_id, addHoursIso(1));
      return tok;
    });
    const actionUrl = `/reset-password?token=${encodeURIComponent(rawToken)}`;
    const sent = await sendEmail({
      to: acc.email,
      subject: 'Reset your ManyFans password',
      purpose: 'ResetPassword',
      actionUrl,
      text: `Hello ${acc.display_name},\n\nUse this single-use link within 1 hour to choose a new password:\n${config.clientUrl}${actionUrl}\n`,
    });
    if (sent.accepted && config.enableDevSandbox) {
      devResetUrl = actionUrl;
    }
  }

  res.json({
    acknowledged: true,
    message:
      'If an active account matches that email address, we have sent a secure password-reset link to your mailbox.',
    ...(devResetUrl ? { devResetUrl } : {}),
  });
}

/**
 * U4 Reset password — Step 2: Confirm new password (C_PasswordResetControl.resetPassword)
 */
export async function resetPassword(req, res) {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const hash = sha256Bytes(parsed.data.token);
  const now = nowIso();

  withTransaction((db) => {
    const row = db
      .prepare(
        `SELECT t.account_id, t.expires_at, t.used_at, a.status
         FROM account_token t
         JOIN account a ON a.account_id = t.account_id
         WHERE t.token_hash = ? AND t.purpose = 'ResetPassword'`
      )
      .get(hash);

    if (!row || row.used_at !== null || row.expires_at <= now) {
      throw new AppError(
        400,
        'This password-reset link is invalid or has expired. Please request a new one.',
        'INVALID_RESET_TOKEN'
      );
    }
    if (row.status !== 'Active') {
      throw new AppError(403, 'This account is not active and cannot reset its password.', 'ACCOUNT_INACTIVE');
    }

    const pwHash = bcrypt.hashSync(parsed.data.password, 10);
    db.prepare('UPDATE account SET password_hash = ? WHERE account_id = ?').run(pwHash, row.account_id);
    db.prepare('UPDATE account_token SET used_at = ? WHERE token_hash = ?').run(now, hash);
    // Revoke all existing sessions for security
    db.prepare(
      'UPDATE account_session SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL'
    ).run(now, row.account_id);

    logAudit(db, {
      actorId: Number(row.account_id),
      action: 'PasswordReset',
      sourceRef: `ACCOUNT:${row.account_id}`,
    });
  });

  res.json({
    reset: true,
    message: 'Your password has been updated. Please sign in with your new password.',
  });
}

/**
 * U5 Update personal profile (C_ProfileControl.updateProfile)
 */
export async function updateProfile(req, res) {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR', parsed.error.issues);
  }
  const { display_name, phone, default_address } = parsed.data;
  const db = getDb();

  db.prepare(
    `UPDATE account
     SET display_name = ?, phone = ?, default_address = ?
     WHERE account_id = ?`
  ).run(display_name, phone || null, default_address || null, req.user.account_id);

  const updated = db.prepare('SELECT * FROM account WHERE account_id = ?').get(req.user.account_id);
  logAudit(db, {
    actorId: req.user.account_id,
    action: 'ProfileUpdated',
    sourceRef: `ACCOUNT:${req.user.account_id}`,
    newValue: { display_name, phone: phone || null },
  });

  res.json({
    user: publicAccount(updated),
    message: 'Personal profile saved successfully.',
  });
}
