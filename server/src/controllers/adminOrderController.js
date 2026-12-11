import { z } from 'zod';
import { getDb, withTransaction, nowIso } from '../db/connection.js';
import { hydrateOrder } from './orderController.js';
import { logAudit } from '../services/auditService.js';
import { AppError, formatVndPlain } from '../utils/errors.js';

const stageSchema = z.object({
  event_ref: z.string().trim().max(80).optional(),
});

const codSchema = z.object({
  amount: z.number().int().min(0, 'Collected amount must be a valid VND integer.'),
  receipt_ref: z.string().trim().min(3, 'Carrier COD receipt reference is required.').max(80),
});

/**
 * A3 List all orders with filter tabs matching Figma Order Management screen
 */
export async function listAdminOrders(req, res) {
  const db = getDb();
  const statusFilter = String(req.query.status || 'All').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  const rows = db.prepare('SELECT * FROM sales_order ORDER BY placed_at DESC').all();
  const all = rows.map((r) => hydrateOrder(db, r));

  const counts = {
    All: all.length,
    'Awaiting payment': all.filter((o) => o.status === 'Awaiting payment').length,
    'Ready for dispatch': all.filter((o) => o.status === 'Ready for dispatch').length,
    Dispatched: all.filter((o) => o.status === 'Dispatched').length,
    'COD Pending': all.filter(
      (o) => o.status === 'Delivered' && o.payment?.method === 'COD' && o.payment?.status === 'Pending'
    ).length,
    Delivered: all.filter((o) => o.status === 'Delivered').length,
    Cancelled: all.filter((o) => o.status === 'Cancelled').length,
  };

  let filtered = all;
  if (statusFilter === 'COD Pending') {
    filtered = all.filter(
      (o) => o.status === 'Delivered' && o.payment?.method === 'COD' && o.payment?.status === 'Pending'
    );
  } else if (statusFilter && statusFilter !== 'All') {
    filtered = all.filter((o) => o.status === statusFilter);
  }

  if (q) {
    filtered = filtered.filter(
      (o) =>
        o.order_no.toLowerCase().includes(q) ||
        o.recipient.toLowerCase().includes(q) ||
        (o.customer?.email || '').toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q)
    );
  }

  res.json({ orders: filtered, counts });
}

/**
 * A3 Dispatch order: Ready for dispatch -> Dispatched
 * Atomically consumes stock_reservation and deducts BOTH on_hand and reserved!
 */
export async function dispatchOrder(req, res) {
  const orderNo = String(req.params.orderNo || '').trim();
  const parsed = stageSchema.safeParse(req.body || {});
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const eventRef = parsed.data.event_ref || `HANDOVER-${orderNo}`;

  const order = withTransaction((db) => {
    const row = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    if (!row) throw new AppError(404, 'Order not found.');

    if (row.status === 'Dispatched') {
      return { order: hydrateOrder(db, row), alreadyDone: true };
    }
    if (row.status !== 'Ready for dispatch') {
      throw new AppError(
        409,
        `Cannot dispatch order ${orderNo} from status "${row.status}". Only orders Ready for dispatch can be dispatched.`,
        'INVALID_STATUS_TRANSITION'
      );
    }

    const dispatchedAt = nowIso();
    const activeRes = db
      .prepare(`SELECT sku, qty FROM stock_reservation WHERE order_no = ? AND status = 'Active'`)
      .all(orderNo);

    for (const r of activeRes) {
      const qty = Number(r.qty);
      db.prepare(
        `UPDATE stock_reservation SET status = 'Consumed' WHERE order_no = ? AND sku = ? AND status = 'Active'`
      ).run(orderNo, r.sku);
      db.prepare(
        'UPDATE stock_balance SET on_hand = on_hand - ?, reserved = reserved - ? WHERE sku = ?'
      ).run(qty, qty, r.sku);
      db.prepare(
        `INSERT INTO stock_movement (sku, kind, delta, event_ref, reason, recorded_at)
         VALUES (?, 'Dispatch', ?, ?, ?, ?)`
      ).run(r.sku, -qty, orderNo, `Dispatched (${eventRef})`, dispatchedAt);
    }

    db.prepare(`UPDATE sales_order SET status = 'Dispatched' WHERE order_no = ?`).run(orderNo);
    db.prepare(
      `INSERT INTO order_event (order_no, status, event_at, event_ref)
       VALUES (?, 'Dispatched', ?, ?)`
    ).run(orderNo, dispatchedAt, eventRef);

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'OrderDispatched',
      sourceRef: `ORDER:${orderNo}`,
      oldValue: { status: 'Ready for dispatch' },
      newValue: { status: 'Dispatched', event_ref: eventRef },
    });

    const updated = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    return { order: hydrateOrder(db, updated), alreadyDone: false };
  });

  res.json({
    order: order.order,
    alreadyDone: order.alreadyDone,
    message: order.alreadyDone
      ? `Order ${orderNo} was already marked Dispatched.`
      : `Order ${orderNo} dispatched. Reserved and on-hand stock deducted.`,
  });
}

/**
 * A3 Confirm delivery: Dispatched -> Delivered (starts whole-order return window)
 */
export async function deliverOrder(req, res) {
  const orderNo = String(req.params.orderNo || '').trim();
  const parsed = stageSchema.safeParse(req.body || {});
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const eventRef = parsed.data.event_ref || `POD-${orderNo}`;

  const result = withTransaction((db) => {
    const row = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    if (!row) throw new AppError(404, 'Order not found.');

    if (row.status === 'Delivered') {
      return { order: hydrateOrder(db, row), alreadyDone: true };
    }
    if (row.status !== 'Dispatched') {
      throw new AppError(
        409,
        `Cannot confirm delivery for ${orderNo} from status "${row.status}". Record dispatch first.`,
        'INVALID_STATUS_TRANSITION'
      );
    }

    const deliveredAt = nowIso();
    db.prepare(`UPDATE sales_order SET status = 'Delivered' WHERE order_no = ?`).run(orderNo);
    db.prepare(
      `INSERT INTO order_event (order_no, status, event_at, event_ref)
       VALUES (?, 'Delivered', ?, ?)`
    ).run(orderNo, deliveredAt, eventRef);

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'OrderDelivered',
      sourceRef: `ORDER:${orderNo}`,
      oldValue: { status: 'Dispatched' },
      newValue: { status: 'Delivered', event_ref: eventRef },
    });

    const updated = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    return { order: hydrateOrder(db, updated), alreadyDone: false };
  });

  res.json({
    order: result.order,
    alreadyDone: result.alreadyDone,
    message: result.alreadyDone
      ? `Order ${orderNo} was already marked Delivered.`
      : `Delivery confirmed for ${orderNo}. Whole-order return window has started.`,
  });
}

/**
 * A3 Record COD collection AFTER delivery (C_OrderPaymentControl)
 */
export async function recordCodCollection(req, res) {
  const orderNo = String(req.params.orderNo || '').trim();
  const parsed = codSchema.safeParse({
    amount: Number(req.body?.amount),
    receipt_ref: req.body?.receipt_ref,
  });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const { amount, receipt_ref } = parsed.data;

  const result = withTransaction((db) => {
    const row = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    if (!row) throw new AppError(404, 'Order not found.');

    const pay = db.prepare('SELECT * FROM payment WHERE order_no = ?').get(orderNo);
    if (!pay || pay.method !== 'COD') {
      throw new AppError(409, `Order ${orderNo} is not a Cash on Delivery (COD) order.`, 'NOT_COD');
    }

    if (row.status !== 'Delivered') {
      throw new AppError(
        409,
        `COD collection is locked until delivery is confirmed. Current order status: "${row.status}".`,
        'NOT_DELIVERED'
      );
    }

    // Idempotent duplicate check on same order + receipt_ref
    if (pay.status === 'Paid') {
      if (pay.receipt_ref === receipt_ref && Number(pay.received) === amount) {
        return { order: hydrateOrder(db, row), duplicate: true };
      }
      throw new AppError(
        409,
        `COD payment for ${orderNo} was already recorded under receipt "${pay.receipt_ref}".`,
        'ALREADY_PAID'
      );
    }

    const otherDup = db
      .prepare(`SELECT order_no FROM payment WHERE method = 'COD' AND receipt_ref = ?`)
      .get(receipt_ref);
    if (otherDup) {
      throw new AppError(
        409,
        `COD receipt reference "${receipt_ref}" was already used on order ${otherDup.order_no}.`,
        'DUPLICATE_RECEIPT'
      );
    }

    if (amount !== Number(pay.amount_due)) {
      throw new AppError(
        400,
        `Collected amount must match the exact order total (${formatVndPlain(pay.amount_due)}). Entered: ${formatVndPlain(amount)}.`,
        'AMOUNT_MISMATCH'
      );
    }

    const receivedAt = nowIso();
    db.prepare(
      `UPDATE payment
       SET status = 'Paid', received = ?, receipt_ref = ?, received_at = ?
       WHERE order_no = ?`
    ).run(amount, receipt_ref, receivedAt, orderNo);

    // Edge case: if an approved whole-order return on this COD order was already Inspected before COD was recorded, open its pending refund now!
    const inspReturn = db
      .prepare(`SELECT return_id FROM return_request WHERE order_no = ? AND status = 'Inspected' AND case_slot = 1`)
      .get(orderNo);
    if (inspReturn) {
      db.prepare(
        `INSERT OR IGNORE INTO refund (order_no, return_id, amount_due, paid_amount, status, payout_ref, paid_at)
         VALUES (?, ?, ?, 0, 'Pending', NULL, NULL)`
      ).run(orderNo, inspReturn.return_id, amount);
    }

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'CodCollected',
      sourceRef: `ORDER:${orderNo}`,
      oldValue: { payment_status: 'Pending' },
      newValue: { payment_status: 'Paid', amount, receipt_ref },
    });

    const updated = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    return { order: hydrateOrder(db, updated), duplicate: false };
  });

  res.json({
    order: result.order,
    duplicate: result.duplicate,
    message: result.duplicate
      ? `Existing COD payment (${receipt_ref}) confirmed — duplicate ignored.`
      : `COD collection of ${formatVndPlain(amount)} verified for ${orderNo}. Payment marked Paid.`,
  });
}
