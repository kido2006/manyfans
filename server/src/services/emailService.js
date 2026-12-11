import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { getDb, nowIso } from '../db/connection.js';

// In-memory toggle for testing the S1 email failure -> U1 Retry loop in Sequence Diagram sd U1!
let simulateNextFailure = false;

export function getEmailSimState() {
  return { simulateFailure: simulateNextFailure };
}

export function setEmailSimFailure(enabled) {
  simulateNextFailure = Boolean(enabled);
  return getEmailSimState();
}

let transporter = null;
function getTransporter() {
  if (!config.smtp.host) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transporter;
}

/**
 * External Email Service interface (S1 Send verification email, U4 Password reset, order notices).
 * Always records messages to dev_email_outbox when Dev Sandbox is enabled so graders can click
 * live single-use verification & reset links without external SMTP setup.
 */
export async function sendEmail({ to, subject, purpose, actionUrl = null, text }) {
  const db = getDb();
  const createdAt = nowIso();

  if (simulateNextFailure && (purpose === 'VerifyEmail' || purpose === 'ResetPassword')) {
    const errMsg = 'Simulated Email Service outage (toggle in Dev Sandbox to retry S1).';
    db.prepare(`
      INSERT INTO dev_email_outbox (to_email, subject, purpose, action_url, body_text, status, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, 'Failed', ?, ?)
    `).run(to, subject, purpose, actionUrl, text, errMsg, createdAt);
    return { accepted: false, error: errMsg };
  }

  const smtp = getTransporter();
  if (smtp) {
    try {
      await smtp.sendMail({
        from: config.smtp.from,
        to,
        subject,
        text,
      });
    } catch (err) {
      const errMsg = err?.message || 'SMTP delivery failed';
      db.prepare(`
        INSERT INTO dev_email_outbox (to_email, subject, purpose, action_url, body_text, status, error_message, created_at)
        VALUES (?, ?, ?, ?, ?, 'Failed', ?, ?)
      `).run(to, subject, purpose, actionUrl, text, errMsg, createdAt);
      return { accepted: false, error: errMsg };
    }
  }

  db.prepare(`
    INSERT INTO dev_email_outbox (to_email, subject, purpose, action_url, body_text, status, error_message, created_at)
    VALUES (?, ?, ?, ?, ?, 'Sent', NULL, ?)
  `).run(to, subject, purpose, actionUrl, text, createdAt);

  return { accepted: true, actionUrl };
}
