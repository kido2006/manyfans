import { z } from 'zod';
import { getDb, withTransaction, nowIso, addDaysIso } from '../db/connection.js';
import { getActivePolicy, formatPolicy } from '../services/policyService.js';
import { logAudit } from '../services/auditService.js';
import { sendEmail } from '../services/emailService.js';
import { AppError, parseJson, formatVndPlain } from '../utils/errors.js';

const checkoutSchema = z.object({
  recipient: z.string().trim().min(2, 'Recipient name is required.').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-.\s()]{7,25}$/, 'Please enter a valid contact phone number.'),
  address: z.string().trim().min(6, 'Please enter a complete delivery address.').max(350),
  shipping_area: z.string().trim().optional(),
  payment_method: z.enum(['COD', 'Transfer']),
});

const webhookSchema = z.object({
  order_no: z.string().trim().min(1, 'Order reference is required.').max(24),
  amount: z.number().int().min(0, 'Amount must be a non-negative integer in VND.'),
  receipt_ref: z.string().trim().min(3, 'Transfer receipt reference is required.').max(80),
});

const cancelSchema = z.object({
  reason: z.string().trim().max(255).optional(),
});

function generateOrderNo(db) {
  const year = new Date().getUTCFullYear();
  const prefix = `MF-${year}-`;
  const row = db
    .prepare(
      `SELECT order_no FROM sales_order
       WHERE order_no LIKE ?
       ORDER BY order_no DESC LIMIT 1`
    )
    .get(`${prefix}%`);

  let seq = 852;
  if (row?.order_no) {
    const tail = Number(row.order_no.slice(prefix.length));
    if (Number.isInteger(tail) && tail >= seq) {
      seq = tail + 1;
    }
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function hydrateOrder(db, orderRow) {
  if (!orderRow) return null;
  const orderNo = orderRow.order_no;

  const customer = db
    .prepare('SELECT account_id, display_name, email, phone FROM account WHERE account_id = ?')
    .get(orderRow.customer_id);
  const policyRow = db
    .prepare('SELECT * FROM store_policy WHERE policy_id = ?')
    .get(orderRow.policy_id);
  const policy = policyRow ? formatPolicy(policyRow) : null;

  const items = db
    .prepare(
      `SELECT oi.*, COALESCE(sr.status, 'None') AS reservation_status,
              m.image_refs
       FROM order_item oi
       LEFT JOIN stock_reservation sr ON sr.order_no = oi.order_no AND sr.sku = oi.sku
       LEFT JOIN fan_variant v ON v.sku = oi.sku
       LEFT JOIN fan_model m ON m.model_id = v.model_id
       WHERE oi.order_no = ?
       ORDER BY oi.sku ASC`
    )
    .all(orderNo)
    .map((r) => ({
      sku: r.sku,
      description: r.description,
      qty: Number(r.qty),
      unit_price: Number(r.unit_price),
      line_total: Number(r.qty) * Number(r.unit_price),
      reservation_status: r.reservation_status,
      image: parseJson(r.image_refs, [])[0] || '/images/fan-p1.webp',
    }));

  const events = db
    .prepare('SELECT status, event_at, event_ref FROM order_event WHERE order_no = ? ORDER BY event_at ASC')
    .all(orderNo);

  const payRow = db.prepare('SELECT * FROM payment WHERE order_no = ?').get(orderNo);
  const payment = payRow
    ? {
        method: payRow.method,
        amount_due: Number(payRow.amount_due),
        received: Number(payRow.received),
        status: payRow.status,
        receipt_ref: payRow.receipt_ref,
        received_at: payRow.received_at,
      }
    : null;

  const returns = db
    .prepare('SELECT * FROM return_request WHERE order_no = ? ORDER BY return_id DESC')
    .all(orderNo)
    .map((rr) => {
      const inspections = db
        .prepare('SELECT sku, received_qty, saleable_qty, checked_at FROM return_inspection WHERE return_id = ?')
        .all(rr.return_id)
        .map((ri) => ({
          sku: ri.sku,
          received_qty: Number(ri.received_qty),
          saleable_qty: Number(ri.saleable_qty),
          checked_at: ri.checked_at,
        }));
      return {
        return_id: Number(rr.return_id),
        order_no: rr.order_no,
        reason: rr.reason,
        evidence_refs: parseJson(rr.evidence_refs, []),
        submitted_at: rr.submitted_at,
        status: rr.status,
        decision_note: rr.decision_note,
        decided_at: rr.decided_at,
        case_slot: rr.case_slot == null ? null : Number(rr.case_slot),
        inspections,
      };
    });

  const refundRow = db.prepare('SELECT * FROM refund WHERE order_no = ?').get(orderNo);
  const refund = refundRow
    ? {
        order_no: refundRow.order_no,
        return_id: refundRow.return_id == null ? null : Number(refundRow.return_id),
        amount_due: Number(refundRow.amount_due),
        paid_amount: Number(refundRow.paid_amount),
        status: refundRow.status,
        payout_ref: refundRow.payout_ref,
        paid_at: refundRow.paid_at,
      }
    : null;

  const deliveredEvent = events.find((e) => e.status === 'Delivered');
  const returnDays = policy?.return_days ?? 7;
  const returnDeadline = deliveredEvent
    ? addDaysIso(returnDays, new Date(deliveredEvent.event_at))
    : null;
  const hasActiveOrCompletedReturn = returns.some((r) => r.case_slot === 1);
  const now = nowIso();
  const canCancel = orderRow.status === 'Awaiting payment' || orderRow.status === 'Ready for dispatch';
  const canRequestReturn =
    orderRow.status === 'Delivered' &&
    Boolean(returnDeadline && now <= returnDeadline) &&
    !hasActiveOrCompletedReturn;

  const subtotal = items.reduce((s, i) => s + i.line_total, 0);

  return {
    order_no: orderNo,
    customer_id: Number(orderRow.customer_id),
    customer: customer
      ? {
          account_id: Number(customer.account_id),
          display_name: customer.display_name,
          email: customer.email,
          phone: customer.phone || '',
        }
      : null,
    policy_id: Number(orderRow.policy_id),
    policy_snapshot: policy ? { return_days: policy.return_days, effective_at: policy.effective_at } : null,
    placed_at: orderRow.placed_at,
    status: orderRow.status,
    recipient: orderRow.recipient,
    phone: orderRow.phone,
    address: orderRow.address,
    subtotal,
    shipping_fee: Number(orderRow.shipping_fee),
    total: Number(orderRow.total),
    items,
    events,
    payment,
    returns,
    refund,
    delivered_at: deliveredEvent?.event_at || null,
    return_deadline: returnDeadline,
    can_cancel: canCancel,
    can_request_return: canRequestReturn,
    can_record_cod:
      orderRow.status === 'Delivered' && payment?.method === 'COD' && payment?.status === 'Pending',
  };
}

/**
 * C4 Place order + S2 Check and reserve stock (atomic single transaction!)
 */
export async function placeOrder(req, res) {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR', parsed.error.issues);
  }
  const { recipient, phone, address, shipping_area, payment_method } = parsed.data;

  const order = withTransaction((db) => {
    const policy = getActivePolicy(db);
    if (!policy) {
      throw new AppError(500, 'Store policy is missing.');
    }
    if (payment_method === 'COD' && !policy.allow_cod) {
      throw new AppError(400, 'Cash on Delivery (COD) is currently disabled by store policy.', 'METHOD_DISABLED');
    }
    if (payment_method === 'Transfer' && !policy.allow_transfer) {
      throw new AppError(400, 'Bank transfer is currently disabled by store policy.', 'METHOD_DISABLED');
    }

    const cartRow = db.prepare('SELECT cart_id FROM cart WHERE customer_id = ?').get(req.user.account_id);
    if (!cartRow) {
      throw new AppError(400, 'Your shopping cart is empty.', 'EMPTY_CART');
    }

    const lines = db
      .prepare(
        `SELECT ci.sku, ci.qty,
                v.price, v.options, v.active AS v_active,
                m.name AS model_name, m.active AS m_active,
                COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved
         FROM cart_item ci
         JOIN fan_variant v ON v.sku = ci.sku
         JOIN fan_model m ON m.model_id = v.model_id
         LEFT JOIN stock_balance sb ON sb.sku = v.sku
         WHERE ci.cart_id = ?
         ORDER BY ci.sku ASC`
      )
      .all(cartRow.cart_id);

    if (lines.length === 0) {
      throw new AppError(400, 'Your shopping cart is empty.', 'EMPTY_CART');
    }

    // S2: Verify ALL variants active and ALL quantities available before writing anything
    const shortages = [];
    for (const l of lines) {
      const available = Number(l.on_hand) - Number(l.reserved);
      if (!l.v_active || !l.m_active) {
        shortages.push({ sku: l.sku, reason: 'Variant deactivated' });
      } else if (Number(l.qty) > available) {
        shortages.push({ sku: l.sku, requested: Number(l.qty), available });
      }
    }
    if (shortages.length > 0) {
      throw new AppError(
        409,
        `Stock check (S2) failed for ${shortages.map((s) => s.sku).join(', ')}. Your order was rolled back.`,
        'STOCK_SHORTAGE',
        shortages
      );
    }

    // Compute shipping fee from active store policy snapshot
    const areas = policy.shipping_rules?.areas || [];
    const matchedArea = shipping_area ? areas.find((a) => a.code === shipping_area) : null;
    const shippingFee = matchedArea
      ? Number(matchedArea.fee)
      : Number(policy.shipping_rules?.defaultFee ?? 35000);

    const subtotal = lines.reduce((sum, l) => sum + Number(l.price) * Number(l.qty), 0);
    const total = subtotal + shippingFee;
    const orderNo = generateOrderNo(db);
    const placedAt = nowIso();
    const initialStatus = payment_method === 'COD' ? 'Ready for dispatch' : 'Awaiting payment';

    db.prepare(
      `INSERT INTO sales_order (order_no, customer_id, policy_id, placed_at, status, recipient, phone, address, shipping_fee, total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(orderNo, req.user.account_id, policy.policy_id, placedAt, initialStatus, recipient, phone, address, shippingFee, total);

    const insItem = db.prepare(
      'INSERT INTO order_item (order_no, sku, description, qty, unit_price) VALUES (?, ?, ?, ?, ?)'
    );
    const insRes = db.prepare(
      `INSERT INTO stock_reservation (order_no, sku, qty, status) VALUES (?, ?, ?, 'Active')`
    );
    const updStock = db.prepare('UPDATE stock_balance SET reserved = reserved + ? WHERE sku = ?');

    for (const l of lines) {
      const opts = parseJson(l.options, {});
      const desc = opts.finish ? `${l.model_name} — ${opts.finish}` : l.model_name;
      const qty = Number(l.qty);
      insItem.run(orderNo, l.sku, desc, qty, Number(l.price));
      insRes.run(orderNo, l.sku, qty);
      updStock.run(qty, l.sku);
    }

    db.prepare(
      'INSERT INTO order_event (order_no, status, event_at, event_ref) VALUES (?, ?, ?, ?)'
    ).run(orderNo, initialStatus, placedAt, payment_method === 'COD' ? 'CHECKOUT-COD' : 'CHECKOUT-TRANSFER');

    db.prepare(
      `INSERT INTO payment (order_no, method, amount_due, received, status, receipt_ref, received_at)
       VALUES (?, ?, ?, 0, 'Pending', NULL, NULL)`
    ).run(orderNo, payment_method, total);

    // Clear cart inside same atomic transaction
    db.prepare('DELETE FROM cart_item WHERE cart_id = ?').run(cartRow.cart_id);

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'OrderPlaced',
      sourceRef: `ORDER:${orderNo}`,
      newValue: { status: initialStatus, method: payment_method, total, policy_id: policy.policy_id },
    });

    const saved = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    return hydrateOrder(db, saved);
  });

  // Notify customer asynchronously via Email Service
  await sendEmail({
    to: req.user.email,
    subject:
      payment_method === 'COD'
        ? `ManyFans — Order ${order.order_no} confirmed (COD)`
        : `ManyFans — Awaiting bank transfer for ${order.order_no}`,
    purpose: 'OrderPlaced',
    actionUrl: payment_method === 'COD' ? `/orders/${order.order_no}/confirmed` : `/orders/${order.order_no}/transfer`,
    text:
      payment_method === 'COD'
        ? `Your COD order ${order.order_no} (${formatVndPlain(order.total)}) is Ready for dispatch. Please pay the full amount upon delivery.`
        : `Please transfer the exact amount of ${formatVndPlain(order.total)} with reference ${order.order_no} to confirm your order.`,
  });

  res.status(201).json({ order });
}

/**
 * C4 External Payment Service Webhook (C_PaymentControl.reportVerifiedTransfer)
 * Enforces exact reference & full amount match, idempotency on duplicate notifications,
 * and NEVER reopens a cancelled order!
 */
export async function paymentWebhook(req, res) {
  const parsed = webhookSchema.safeParse({
    order_no: req.body?.order_no,
    amount: Number(req.body?.amount),
    receipt_ref: req.body?.receipt_ref,
  });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const { order_no, amount, receipt_ref } = parsed.data;

  const outcome = withTransaction((db) => {
    // Idempotency: if this exact receipt_ref was already recorded for Transfer, ignore duplicate safely
    const dup = db
      .prepare(`SELECT order_no, received, received_at FROM payment WHERE method = 'Transfer' AND receipt_ref = ?`)
      .get(receipt_ref);
    if (dup) {
      return {
        outcome: 'duplicate_ignored',
        status: 200,
        message: `Duplicate notification ignored. Receipt ${receipt_ref} was already applied to ${dup.order_no}.`,
        order_no: dup.order_no,
      };
    }

    const order = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(order_no);
    if (!order) {
      logAudit(db, {
        actorId: null,
        action: 'TransferUnmatched',
        sourceRef: `TRANSFER:${receipt_ref}`,
        newValue: { order_no, amount, reason: 'Order reference not found' },
      });
      return {
        outcome: 'unmatched',
        status: 200,
        message: `Unmatched transfer flagged: order reference ${order_no} was not found.`,
      };
    }

    const pay = db.prepare('SELECT * FROM payment WHERE order_no = ?').get(order_no);
    if (!pay || pay.method !== 'Transfer') {
      logAudit(db, {
        actorId: null,
        action: 'TransferUnmatched',
        sourceRef: `ORDER:${order_no}`,
        newValue: { receipt_ref, amount, reason: 'Order does not use bank transfer' },
      });
      return {
        outcome: 'unmatched',
        status: 200,
        message: `Transfer flagged: order ${order_no} uses ${pay?.method || 'unknown'} payment.`,
      };
    }

    // Never reopen a cancelled order!
    if (order.status === 'Cancelled') {
      logAudit(db, {
        actorId: null,
        action: 'TransferLateCancelled',
        sourceRef: `ORDER:${order_no}`,
        newValue: { receipt_ref, amount, reason: 'Order was already cancelled; never reopened' },
      });
      return {
        outcome: 'rejected_cancelled',
        status: 200,
        message: `Order ${order_no} is already Cancelled and cannot be reopened. Transfer logged for review.`,
      };
    }

    if (pay.status === 'Paid') {
      return {
        outcome: 'duplicate_ignored',
        status: 200,
        message: `Order ${order_no} is already Paid (${pay.receipt_ref}). Duplicate transfer ignored.`,
        order_no,
      };
    }

    if (amount !== Number(pay.amount_due)) {
      logAudit(db, {
        actorId: null,
        action: 'TransferUnmatched',
        sourceRef: `ORDER:${order_no}`,
        oldValue: { expected: Number(pay.amount_due) },
        newValue: { receipt_ref, received: amount, reason: 'Amount mismatch — remains Awaiting payment' },
      });
      return {
        outcome: 'unmatched',
        status: 200,
        message: `Amount mismatch for ${order_no}: expected ${formatVndPlain(pay.amount_due)}, received ${formatVndPlain(amount)}. Order remains Awaiting payment.`,
      };
    }

    const paidAt = nowIso();
    db.prepare(
      `UPDATE payment
       SET status = 'Paid', received = ?, receipt_ref = ?, received_at = ?
       WHERE order_no = ?`
    ).run(amount, receipt_ref, paidAt, order_no);

    db.prepare(`UPDATE sales_order SET status = 'Ready for dispatch' WHERE order_no = ?`).run(order_no);
    db.prepare(
      `INSERT OR IGNORE INTO order_event (order_no, status, event_at, event_ref)
       VALUES (?, 'Ready for dispatch', ?, ?)`
    ).run(order_no, paidAt, receipt_ref);

    logAudit(db, {
      actorId: null,
      action: 'TransferVerified',
      sourceRef: `ORDER:${order_no}`,
      oldValue: { order_status: 'Awaiting payment', payment_status: 'Pending' },
      newValue: { order_status: 'Ready for dispatch', payment_status: 'Paid', receipt_ref, amount },
    });

    const customer = db.prepare('SELECT email FROM account WHERE account_id = ?').get(order.customer_id);
    const updatedOrder = hydrateOrder(db, db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(order_no));

    return {
      outcome: 'verified',
      status: 200,
      message: `Transfer verified! Payment marked Paid and order ${order_no} is now Ready for dispatch.`,
      order: updatedOrder,
      customerEmail: customer?.email,
    };
  });

  if (outcome.outcome === 'verified' && outcome.customerEmail) {
    await sendEmail({
      to: outcome.customerEmail,
      subject: `ManyFans — Payment verified for ${order_no}`,
      purpose: 'OrderConfirmation',
      actionUrl: `/orders/${order_no}/confirmed`,
      text: `We verified your bank transfer of ${formatVndPlain(amount)} (ref ${receipt_ref}). Order ${order_no} is now Ready for dispatch.`,
    });
  }

  const { customerEmail: _omit, status, ...body } = outcome;
  res.status(status).json(body);
}

/**
 * C5 List customer's own orders (C_OrderTrackingControl.listOwnOrders)
 */
export async function listMyOrders(req, res) {
  const db = getDb();
  const statusFilter = String(req.query.status || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  const rows = db
    .prepare('SELECT * FROM sales_order WHERE customer_id = ? ORDER BY placed_at DESC')
    .all(req.user.account_id);

  const allOrders = rows.map((r) => hydrateOrder(db, r));
  const counts = {
    all: allOrders.length,
    'Awaiting payment': 0,
    'Ready for dispatch': 0,
    Dispatched: 0,
    Delivered: 0,
    Cancelled: 0,
  };
  for (const o of allOrders) {
    if (counts[o.status] !== undefined) counts[o.status] += 1;
  }

  let filtered = allOrders;
  if (statusFilter && statusFilter !== 'All') {
    filtered = filtered.filter((o) => o.status === statusFilter);
  }
  if (q) {
    filtered = filtered.filter(
      (o) =>
        o.order_no.toLowerCase().includes(q) ||
        o.items.some((i) => i.description.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q))
    );
  }

  res.json({ orders: filtered, counts });
}

/**
 * C5 Get single order details with strict ownership check
 */
export async function getMyOrder(req, res) {
  const orderNo = String(req.params.orderNo || '').trim();
  const db = getDb();
  const row = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
  if (!row) {
    throw new AppError(404, 'Order not found.', 'NOT_FOUND');
  }
  if (Number(row.customer_id) !== req.user.account_id && req.user.role !== 'Administrator') {
    throw new AppError(403, 'You do not have permission to view another customer’s order.', 'FORBIDDEN');
  }
  res.json({ order: hydrateOrder(db, row) });
}

/**
 * C6 Cancel order before dispatch (C_CancellationControl.cancelOrder)
 * Releases stock reservation once; queues full Refund row automatically if Paid!
 */
export async function cancelMyOrder(req, res) {
  const orderNo = String(req.params.orderNo || '').trim();
  const parsed = cancelSchema.safeParse(req.body || {});
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const reason = parsed.data.reason || 'Cancelled by customer before dispatch';

  const result = withTransaction((db) => {
    const order = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    if (!order) {
      throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    }
    if (Number(order.customer_id) !== req.user.account_id) {
      throw new AppError(403, 'You can only cancel orders that you own.', 'FORBIDDEN');
    }
    if (order.status !== 'Awaiting payment' && order.status !== 'Ready for dispatch') {
      throw new AppError(
        409,
        `Order ${orderNo} cannot be cancelled while its status is "${order.status}". Only orders Awaiting payment or Ready for dispatch can be cancelled.`,
        'CANNOT_CANCEL'
      );
    }

    const cancelledAt = nowIso();
    const prevStatus = order.status;

    db.prepare(`UPDATE sales_order SET status = 'Cancelled' WHERE order_no = ?`).run(orderNo);
    db.prepare(
      `INSERT INTO order_event (order_no, status, event_at, event_ref)
       VALUES (?, 'Cancelled', ?, ?)`
    ).run(orderNo, cancelledAt, reason.slice(0, 80));

    // Release active reservations ONCE
    const activeRes = db
      .prepare(`SELECT sku, qty FROM stock_reservation WHERE order_no = ? AND status = 'Active'`)
      .all(orderNo);
    for (const r of activeRes) {
      db.prepare(
        `UPDATE stock_reservation SET status = 'Released' WHERE order_no = ? AND sku = ? AND status = 'Active'`
      ).run(orderNo, r.sku);
      db.prepare('UPDATE stock_balance SET reserved = reserved - ? WHERE sku = ?').run(Number(r.qty), r.sku);
    }

    // If paid before dispatch, create pending full refund row (return_id = NULL)
    const pay = db.prepare('SELECT * FROM payment WHERE order_no = ?').get(orderNo);
    let refundQueued = false;
    if (pay && pay.status === 'Paid' && Number(pay.received) > 0) {
      const existingRef = db.prepare('SELECT order_no FROM refund WHERE order_no = ?').get(orderNo);
      if (!existingRef) {
        db.prepare(
          `INSERT INTO refund (order_no, return_id, amount_due, paid_amount, status, payout_ref, paid_at)
           VALUES (?, NULL, ?, 0, 'Pending', NULL, NULL)`
        ).run(orderNo, Number(pay.received));
        refundQueued = true;
      }
    }

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'OrderCancelled',
      sourceRef: `ORDER:${orderNo}`,
      oldValue: { status: prevStatus },
      newValue: {
        status: 'Cancelled',
        reason,
        releasedSkus: activeRes.map((r) => ({ sku: r.sku, qty: Number(r.qty) })),
        refundQueued,
      },
    });

    const updated = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    return { order: hydrateOrder(db, updated), refundQueued };
  });

  res.json({
    ...result,
    message: result.refundQueued
      ? `Order ${orderNo} cancelled, reserved stock released, and a full refund has been queued for Administrator payout.`
      : `Order ${orderNo} cancelled and reserved stock released.`,
  });
}

/**
 * C7 Whole-Order Return Request (C_ReturnRequestControl.submitWholeOrderReturn)
 * Locks ALL original items & quantities; checks original purchase policy window & case_slot=1.
 */
export async function submitReturnRequest(req, res) {
  const orderNo = String(req.params.orderNo || '').trim();
  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 8) {
    throw new AppError(400, 'Please describe the reason for returning the order (at least 8 characters).', 'VALIDATION_ERROR');
  }

  // Collect real uploaded evidence files + optional text note
  const uploadedFiles = Array.isArray(req.files) ? req.files : [];
  const evidenceRefs = uploadedFiles.map((f) => ({
    name: f.originalname,
    url: `/uploads/${f.filename}`,
    size: f.size,
    mime: f.mimetype,
  }));

  const extraEvidence = String(req.body?.evidence_note || '').trim();
  if (extraEvidence) {
    evidenceRefs.push({ name: extraEvidence, note: 'Customer reference' });
  }

  const order = withTransaction((db) => {
    const row = db.prepare('SELECT * FROM sales_order WHERE order_no = ?').get(orderNo);
    if (!row) {
      throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    }
    if (Number(row.customer_id) !== req.user.account_id) {
      throw new AppError(403, 'You can only request a return for your own delivered orders.', 'FORBIDDEN');
    }
    if (row.status !== 'Delivered') {
      throw new AppError(409, 'Only delivered orders are eligible for a whole-order return request.', 'NOT_DELIVERED');
    }

    const delivEvent = db
      .prepare(`SELECT event_at FROM order_event WHERE order_no = ? AND status = 'Delivered'`)
      .get(orderNo);
    const policy = db.prepare('SELECT return_days FROM store_policy WHERE policy_id = ?').get(row.policy_id);
    const returnDays = Number(policy?.return_days ?? 7);
    const deadline = addDaysIso(returnDays, new Date(delivEvent.event_at));
    const now = nowIso();

    if (now > deadline) {
      throw new AppError(
        409,
        `The original ${returnDays}-day whole-order return window expired on ${deadline.slice(0, 10)}.`,
        'RETURN_WINDOW_EXPIRED'
      );
    }

    const existing = db
      .prepare('SELECT return_id, status FROM return_request WHERE order_no = ? AND case_slot = 1')
      .get(orderNo);
    if (existing) {
      throw new AppError(
        409,
        `Order ${orderNo} already has an active or completed return request (#RET-${existing.return_id}, status: ${existing.status}).`,
        'DUPLICATE_RETURN'
      );
    }

    const returnId = Number(
      db
        .prepare(
          `INSERT INTO return_request (order_no, reason, evidence_refs, submitted_at, status, decision_note, decided_at, case_slot)
           VALUES (?, ?, ?, ?, 'Submitted', NULL, NULL, 1)`
        )
        .run(orderNo, reason, JSON.stringify(evidenceRefs), now).lastInsertRowid
    );

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'ReturnRequested',
      sourceRef: `RET:${returnId}`,
      newValue: { order_no: orderNo, reason, evidenceCount: evidenceRefs.length },
    });

    return {
      return_id: returnId,
      order: hydrateOrder(db, row),
    };
  });

  res.status(201).json({
    ...order,
    message: `Whole-order return request #RET-${order.return_id} submitted for review.`,
  });
}
