import { z } from 'zod';
import { getDb, withTransaction, nowIso } from '../db/connection.js';
import { hydrateOrder } from './orderController.js';
import { logAudit } from '../services/auditService.js';
import { AppError, formatVndPlain } from '../utils/errors.js';

const decisionSchema = z.object({
  decision: z.enum(['Approved', 'Rejected']),
  decision_note: z.string().trim().max(255).optional().default(''),
});

const inspectionSchema = z.object({
  lines: z
    .array(
      z.object({
        sku: z.string().trim().min(1),
        received_qty: z.number().int().min(0),
        saleable_qty: z.number().int().min(0),
      })
    )
    .min(1, 'Provide inspection counts for every purchased line.'),
});

const refundSchema = z.object({
  paid_amount: z.number().int().min(0),
  payout_ref: z.string().trim().min(3, 'A unique payout reference is required.').max(80),
});

/**
 * A4 List all whole-order return cases AND paid-cancellation refunds in one queue
 */
export async function listReturnsAndRefunds(_req, res) {
  const db = getDb();

  const returnRows = db
    .prepare('SELECT * FROM return_request ORDER BY submitted_at DESC, return_id DESC')
    .all();

  const cancellationRefundRows = db
    .prepare('SELECT * FROM refund WHERE return_id IS NULL ORDER BY order_no DESC')
    .all();

  const cases = [];

  for (const rr of returnRows) {
    const orderRow = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(rr.order_no);
    const order = hydrateOrder(db, orderRow);
    const matchedRet = order.returns.find((r) => r.return_id === Number(rr.return_id));
    cases.push({
      case_id: `RET-${rr.return_id}`,
      case_type: 'whole_order_return',
      return_id: Number(rr.return_id),
      order_no: rr.order_no,
      submitted_at: rr.submitted_at,
      return_status: rr.status,
      refund_status: order.refund?.status || null,
      amount_due: order.refund?.amount_due ?? order.payment?.received ?? order.total,
      payment_status: order.payment?.status || 'Pending',
      payment_method: order.payment?.method || 'Transfer',
      customer_name: order.customer?.display_name || order.recipient,
      return_request: matchedRet,
      refund: order.refund,
      order,
    });
  }

  for (const rf of cancellationRefundRows) {
    const orderRow = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(rf.order_no);
    const order = hydrateOrder(db, orderRow);
    const cancelEvt = order.events.find((e) => e.status === 'Cancelled');
    cases.push({
      case_id: `CAN-${rf.order_no.slice(-4)}`,
      case_type: 'paid_cancellation',
      return_id: null,
      order_no: rf.order_no,
      submitted_at: cancelEvt?.event_at || order.placed_at,
      return_status: null,
      refund_status: rf.status,
      amount_due: Number(rf.amount_due),
      payment_status: order.payment?.status || 'Paid',
      payment_method: order.payment?.method || 'Transfer',
      customer_name: order.customer?.display_name || order.recipient,
      return_request: null,
      refund: order.refund,
      order,
    });
  }

  cases.sort((a, b) => (b.submitted_at || '').localeCompare(a.submitted_at || ''));
  res.json({ cases });
}

/**
 * A4 Step 1: Approve or Reject a Submitted return request (C_ReturnControl.recordDecision)
 * Rejection REQUIRES decision_note and clears case_slot to NULL (preserving history).
 */
export async function decideReturnRequest(req, res) {
  const returnId = Number(req.params.returnId);
  if (!Number.isInteger(returnId) || returnId <= 0) {
    throw new AppError(400, 'Invalid return request ID.');
  }
  const parsed = decisionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const { decision, decision_note } = parsed.data;
  if (decision === 'Rejected' && decision_note.length < 4) {
    throw new AppError(400, 'A rejection reason (at least 4 characters) is required.', 'REASON_REQUIRED');
  }

  const order = withTransaction((db) => {
    const rr = db.prepare('SELECT * FROM return_request WHERE return_id = ?').get(returnId);
    if (!rr) throw new AppError(404, `Return request #RET-${returnId} not found.`);
    if (rr.status !== 'Submitted') {
      throw new AppError(
        409,
        `Return #RET-${returnId} is already "${rr.status}" and cannot be decided again.`,
        'INVALID_STATUS'
      );
    }

    const decidedAt = nowIso();
    const nextSlot = decision === 'Rejected' ? null : 1;
    db.prepare(
      `UPDATE return_request
       SET status = ?, decision_note = ?, decided_at = ?, case_slot = ?
       WHERE return_id = ?`
    ).run(decision, decision_note || null, decidedAt, nextSlot, returnId);

    logAudit(db, {
      actorId: req.user.account_id,
      action: decision === 'Approved' ? 'ReturnApproved' : 'ReturnRejected',
      sourceRef: `RET:${returnId}`,
      oldValue: { status: 'Submitted' },
      newValue: { status: decision, decision_note: decision_note || null, decided_at: decidedAt },
    });

    const orderRow = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(rr.order_no);
    return hydrateOrder(db, orderRow);
  });

  res.json({
    order,
    message:
      decision === 'Approved'
        ? `Return #RET-${returnId} approved. Proceed to inspect all purchased units.`
        : `Return #RET-${returnId} rejected and reason recorded.`,
  });
}

/**
 * A4 Step 2: Inspect all purchased lines for an Approved whole-order return.
 * Keeps case open (Approved) if ANY purchased units are missing.
 * When ALL purchased units are received, marks Inspected, restocks saleable units ONCE,
 * and creates pending refund row (if original payment is Paid).
 */
export async function inspectWholeOrderReturn(req, res) {
  const returnId = Number(req.params.returnId);
  if (!Number.isInteger(returnId) || returnId <= 0) {
    throw new AppError(400, 'Invalid return request ID.');
  }
  const parsed = inspectionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }

  const outcome = withTransaction((db) => {
    const rr = db.prepare('SELECT * FROM return_request WHERE return_id = ?').get(returnId);
    if (!rr) throw new AppError(404, `Return request #RET-${returnId} not found.`);
    if (rr.status === 'Inspected') {
      throw new AppError(409, `Return #RET-${returnId} has already completed inspection and restocking.`, 'ALREADY_INSPECTED');
    }
    if (rr.status !== 'Approved') {
      throw new AppError(
        409,
        `Return #RET-${returnId} must be Approved before recording inspection (current: "${rr.status}").`,
        'NOT_APPROVED'
      );
    }

    const orderItems = db
      .prepare('SELECT sku, qty, description FROM order_item WHERE order_no = ? ORDER BY sku ASC')
      .all(rr.order_no);

    const submittedBySku = new Map(parsed.data.lines.map((l) => [l.sku.toUpperCase(), l]));
    const checkedAt = nowIso();
    const missing = [];

    for (const oi of orderItems) {
      const sub = submittedBySku.get(oi.sku.toUpperCase());
      if (!sub) {
        throw new AppError(400, `Missing inspection count for purchased SKU ${oi.sku}.`, 'MISSING_SKU');
      }
      const bought = Number(oi.qty);
      if (sub.received_qty > bought) {
        throw new AppError(
          400,
          `Received quantity (${sub.received_qty}) cannot exceed purchased quantity (${bought}) for ${oi.sku}.`,
          'EXCEEDS_PURCHASED'
        );
      }
      if (sub.saleable_qty > sub.received_qty) {
        throw new AppError(
          400,
          `Saleable quantity (${sub.saleable_qty}) cannot exceed received quantity (${sub.received_qty}) for ${oi.sku}.`,
          'EXCEEDS_RECEIVED'
        );
      }

      db.prepare(
        `INSERT INTO return_inspection (return_id, order_no, sku, received_qty, saleable_qty, checked_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(return_id, sku) DO UPDATE SET
           received_qty = excluded.received_qty,
           saleable_qty = excluded.saleable_qty,
           checked_at = excluded.checked_at`
      ).run(returnId, rr.order_no, oi.sku, sub.received_qty, sub.saleable_qty, checkedAt);

      if (sub.received_qty < bought) {
        missing.push({ sku: oi.sku, purchased: bought, received: sub.received_qty, missing: bought - sub.received_qty });
      }
    }

    // Whole-order rule: keep open if ANY purchased units are missing!
    if (missing.length > 0) {
      logAudit(db, {
        actorId: req.user.account_id,
        action: 'ReturnInspectionPartial',
        sourceRef: `RET:${returnId}`,
        newValue: { missing },
      });
      const orderRow = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(rr.order_no);
      return { completed: false, missing, restockedTotal: 0, refundCreated: false, order: hydrateOrder(db, orderRow) };
    }

    // All purchased units received -> mark Inspected, restock saleable ONCE, create refund if Paid
    db.prepare(`UPDATE return_request SET status = 'Inspected' WHERE return_id = ?`).run(returnId);

    let restockedTotal = 0;
    for (const oi of orderItems) {
      const sub = submittedBySku.get(oi.sku.toUpperCase());
      if (sub.saleable_qty > 0) {
        db.prepare(
          `INSERT INTO stock_movement (sku, kind, delta, event_ref, reason, recorded_at)
           VALUES (?, 'Return', ?, ?, ?, ?)`
        ).run(oi.sku, sub.saleable_qty, `RET-${returnId}`, `Restocked saleable units from return #RET-${returnId}`, checkedAt);
        db.prepare('UPDATE stock_balance SET on_hand = on_hand + ? WHERE sku = ?').run(sub.saleable_qty, oi.sku);
        restockedTotal += sub.saleable_qty;
      }
    }

    const pay = db.prepare('SELECT * FROM payment WHERE order_no = ?').get(rr.order_no);
    let refundCreated = false;
    let awaitingCodCollection = false;
    if (pay && pay.status === 'Paid' && Number(pay.received) > 0) {
      db.prepare(
        `INSERT OR IGNORE INTO refund (order_no, return_id, amount_due, paid_amount, status, payout_ref, paid_at)
         VALUES (?, ?, ?, 0, 'Pending', NULL, NULL)`
      ).run(rr.order_no, returnId, Number(pay.received));
      refundCreated = true;
    } else {
      awaitingCodCollection = true;
    }

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'ReturnInspected',
      sourceRef: `RET:${returnId}`,
      oldValue: { status: 'Approved' },
      newValue: { status: 'Inspected', restockedTotal, refundCreated, awaitingCodCollection },
    });

    const orderRow = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(rr.order_no);
    return {
      completed: true,
      missing: [],
      restockedTotal,
      refundCreated,
      awaitingCodCollection,
      order: hydrateOrder(db, orderRow),
    };
  });

  res.json({
    ...outcome,
    message: !outcome.completed
      ? `Partial receipt saved. Case #RET-${returnId} stays open until all purchased units are received (${outcome.missing.map((m) => `${m.sku}: missing ${m.missing}`).join(', ')}).`
      : outcome.awaitingCodCollection
      ? `Inspection complete (${outcome.restockedTotal} saleable unit(s) restocked). COD payment has not been collected yet, so no refund is due until collection is verified.`
      : `Inspection complete! Restocked ${outcome.restockedTotal} saleable unit(s) once and queued full refund for ${outcome.order.order_no}.`,
  });
}

/**
 * A4 Step 3: Record completed full-order refund (C_RefundControl.recordFullOrderRefund)
 * Identified by order_no (PK) matching Section 4.3.2 & sd A4 (image46.png)!
 */
export async function recordFullOrderRefund(req, res) {
  const orderNo = String(req.params.orderNo || '').trim();
  const parsed = refundSchema.safeParse({
    paid_amount: Number(req.body?.paid_amount),
    payout_ref: req.body?.payout_ref,
  });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const { paid_amount, payout_ref } = parsed.data;

  const order = withTransaction((db) => {
    const pay = db.prepare('SELECT * FROM payment WHERE order_no = ?').get(orderNo);
    if (!pay || pay.status !== 'Paid') {
      throw new AppError(
        409,
        `Cannot record refund for ${orderNo}: original payment collection has not been verified as Paid.`,
        'PAYMENT_NOT_COLLECTED'
      );
    }

    const rf = db.prepare('SELECT * FROM refund WHERE order_no = ?').get(orderNo);
    if (!rf) {
      throw new AppError(
        404,
        `No pending refund record exists for order ${orderNo}. Complete return inspection or cancel a paid order first.`,
        'NO_REFUND_DUE'
      );
    }
    if (rf.status === 'Refunded') {
      throw new AppError(
        409,
        `Order ${orderNo} was already refunded (ref "${rf.payout_ref}"). Duplicate payouts are rejected.`,
        'ALREADY_REFUNDED'
      );
    }

    const dupRef = db.prepare('SELECT order_no FROM refund WHERE payout_ref = ?').get(payout_ref);
    if (dupRef) {
      throw new AppError(
        409,
        `Payout reference "${payout_ref}" was already used on order ${dupRef.order_no}.`,
        'DUPLICATE_PAYOUT_REF'
      );
    }

    const expected = Number(rf.amount_due);
    if (paid_amount !== expected) {
      throw new AppError(
        400,
        `Whole-order refund must equal the full collected amount (${formatVndPlain(expected)}). Entered: ${formatVndPlain(paid_amount)}.`,
        'AMOUNT_MISMATCH'
      );
    }

    const paidAt = nowIso();
    db.prepare(
      `UPDATE refund
       SET paid_amount = ?, status = 'Refunded', payout_ref = ?, paid_at = ?
       WHERE order_no = ?`
    ).run(paid_amount, payout_ref, paidAt, orderNo);

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'RefundCompleted',
      sourceRef: `ORDER:${orderNo}`,
      oldValue: { status: 'Pending' },
      newValue: {
        status: 'Refunded',
        paid_amount,
        payout_ref,
        return_id: rf.return_id,
        type: rf.return_id ? 'recognized_sale_return' : 'pre_dispatch_cancellation',
      },
    });

    const orderRow = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    return hydrateOrder(db, orderRow);
  });

  res.json({
    order,
    message: `Full refund of ${formatVndPlain(paid_amount)} verified for ${orderNo} (ref ${payout_ref}).`,
  });
}
