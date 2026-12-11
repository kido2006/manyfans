import { getDb } from '../db/connection.js';
import { getEmailSimState, setEmailSimFailure } from '../services/emailService.js';
import { parseJson } from '../utils/errors.js';

export async function getDevEmails(_req, res) {
  const db = getDb();
  const emails = db
    .prepare('SELECT * FROM dev_email_outbox ORDER BY email_id DESC LIMIT 30')
    .all()
    .map((e) => ({
      email_id: Number(e.email_id),
      to_email: e.to_email,
      subject: e.subject,
      purpose: e.purpose,
      action_url: e.action_url,
      body_text: e.body_text,
      status: e.status,
      error_message: e.error_message,
      created_at: e.created_at,
    }));

  const pendingTransfers = db
    .prepare(
      `SELECT o.order_no, o.total, o.recipient, o.placed_at
       FROM sales_order o
       JOIN payment p ON p.order_no = o.order_no
       WHERE o.status = 'Awaiting payment' AND p.method = 'Transfer' AND p.status = 'Pending'
       ORDER BY o.placed_at DESC`
    )
    .all()
    .map((o) => ({
      order_no: o.order_no,
      total: Number(o.total),
      recipient: o.recipient,
      placed_at: o.placed_at,
    }));

  const recentAudit = db
    .prepare(
      `SELECT audit_id, event_at, action, source_ref, new_value
       FROM audit_entry
       WHERE action IN ('TransferVerified', 'TransferUnmatched', 'TransferLateCancelled')
       ORDER BY audit_id DESC LIMIT 10`
    )
    .all()
    .map((r) => ({
      audit_id: Number(r.audit_id),
      event_at: r.event_at,
      action: r.action,
      source_ref: r.source_ref,
      new_value: parseJson(r.new_value, null),
    }));

  res.json({
    emailSim: getEmailSimState(),
    emails,
    pendingTransfers,
    recentPaymentAudit: recentAudit,
  });
}

export async function toggleEmailFailure(req, res) {
  const state = setEmailSimFailure(Boolean(req.body?.simulateFailure));
  res.json(state);
}

export async function clearDevEmails(_req, res) {
  const db = getDb();
  db.prepare('DELETE FROM dev_email_outbox').run();
  res.json({ cleared: true });
}
