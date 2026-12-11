import { z } from 'zod';
import { getDb, withTransaction, nowIso } from '../db/connection.js';
import { logAudit } from '../services/auditService.js';
import { AppError, parseJson } from '../utils/errors.js';

const receiptSchema = z.object({
  sku: z.string().trim().min(1, 'SKU is required.').max(40),
  quantity: z.number().int().min(1, 'Receipt quantity must be a positive integer.').max(100000),
  event_ref: z.string().trim().min(3, 'A unique receipt reference is required.').max(80),
  reason: z.string().trim().max(255).optional(),
});

const adjustmentSchema = z.object({
  sku: z.string().trim().min(1, 'SKU is required.').max(40),
  delta: z
    .number()
    .int()
    .refine((v) => v !== 0, 'Adjustment delta must be non-zero (positive or negative).'),
  event_ref: z.string().trim().min(3, 'A unique audit reference is required.').max(80),
  reason: z.string().trim().min(4, 'A reason is required for stock adjustments.').max(255),
});

/**
 * A2 List inventory stock balances & movement log
 */
export async function getInventoryOverview(req, res) {
  const threshold = req.query.threshold !== undefined ? Math.max(0, Number(req.query.threshold)) : 10;
  const db = getDb();

  const items = db
    .prepare(
      `SELECT v.sku, v.price, v.active AS v_active, v.options,
              m.model_id, m.name AS model_name, m.category, m.active AS m_active,
              COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved
       FROM fan_variant v
       JOIN fan_model m ON m.model_id = v.model_id
       LEFT JOIN stock_balance sb ON sb.sku = v.sku
       ORDER BY m.model_id ASC, v.sku ASC`
    )
    .all()
    .map((r) => {
      const onHand = Number(r.on_hand);
      const reserved = Number(r.reserved);
      const available = onHand - reserved;
      const active = Boolean(r.v_active) && Boolean(r.m_active);
      const opts = parseJson(r.options, {});
      return {
        sku: r.sku,
        model_id: Number(r.model_id),
        model_name: r.model_name,
        finish: opts.finish || '',
        category: r.category,
        price: Number(r.price),
        active,
        on_hand: onHand,
        reserved,
        available,
        low_stock: active && available <= threshold,
      };
    });

  const movements = db
    .prepare(
      `SELECT sm.*, m.name AS model_name
       FROM stock_movement sm
       JOIN fan_variant v ON v.sku = sm.sku
       JOIN fan_model m ON m.model_id = v.model_id
       ORDER BY sm.recorded_at DESC, sm.movement_id DESC
       LIMIT 80`
    )
    .all()
    .map((r) => ({
      movement_id: Number(r.movement_id),
      sku: r.sku,
      model_name: r.model_name,
      kind: r.kind,
      delta: Number(r.delta),
      event_ref: r.event_ref,
      reason: r.reason || '',
      recorded_at: r.recorded_at,
    }));

  const summary = {
    total_skus: items.length,
    total_on_hand: items.reduce((s, i) => s + i.on_hand, 0),
    total_reserved: items.reduce((s, i) => s + i.reserved, 0),
    total_available: items.reduce((s, i) => s + i.available, 0),
    low_stock_count: items.filter((i) => i.low_stock).length,
    threshold,
  };

  res.json({ summary, items, movements });
}

/**
 * A2 Record stock receipt (idempotent — rejects duplicate (sku, 'Receipt', event_ref))
 */
export async function recordStockReceipt(req, res) {
  const parsed = receiptSchema.safeParse({
    sku: req.body?.sku,
    quantity: Number(req.body?.quantity),
    event_ref: req.body?.event_ref,
    reason: req.body?.reason,
  });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const sku = parsed.data.sku.toUpperCase();
  const { quantity, event_ref, reason } = parsed.data;

  const balance = withTransaction((db) => {
    const cur = db.prepare('SELECT on_hand, reserved FROM stock_balance WHERE sku = ?').get(sku);
    if (!cur) {
      throw new AppError(404, `SKU "${sku}" does not exist.`, 'NOT_FOUND');
    }

    const dup = db
      .prepare(`SELECT movement_id FROM stock_movement WHERE sku = ? AND kind = 'Receipt' AND event_ref = ?`)
      .get(sku, event_ref);
    if (dup) {
      throw new AppError(
        409,
        `Duplicate receipt reference "${event_ref}" for ${sku}. Each receipt can only be posted once.`,
        'DUPLICATE_RECEIPT'
      );
    }

    const oldOnHand = Number(cur.on_hand);
    const reserved = Number(cur.reserved);
    const newOnHand = oldOnHand + quantity;

    db.prepare('UPDATE stock_balance SET on_hand = ? WHERE sku = ?').run(newOnHand, sku);
    db.prepare(
      `INSERT INTO stock_movement (sku, kind, delta, event_ref, reason, recorded_at)
       VALUES (?, 'Receipt', ?, ?, ?, ?)`
    ).run(sku, quantity, event_ref, reason || 'Stock replenishment receipt', nowIso());

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'StockReceipt',
      sourceRef: `SKU:${sku}`,
      oldValue: { on_hand: oldOnHand, reserved },
      newValue: { on_hand: newOnHand, reserved, delta: quantity, event_ref },
    });

    return { sku, on_hand: newOnHand, reserved, available: newOnHand - reserved };
  });

  res.status(201).json({
    balance,
    message: `Recorded receipt +${quantity} unit(s) for ${sku} (ref ${event_ref}).`,
  });
}

/**
 * A2 Record stock adjustment (signed delta, mandatory reason, reservation guard: on_hand + delta >= reserved!)
 */
export async function recordStockAdjustment(req, res) {
  const parsed = adjustmentSchema.safeParse({
    sku: req.body?.sku,
    delta: Number(req.body?.delta),
    event_ref: req.body?.event_ref,
    reason: req.body?.reason,
  });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const sku = parsed.data.sku.toUpperCase();
  const { delta, event_ref, reason } = parsed.data;

  const balance = withTransaction((db) => {
    const cur = db.prepare('SELECT on_hand, reserved FROM stock_balance WHERE sku = ?').get(sku);
    if (!cur) {
      throw new AppError(404, `SKU "${sku}" does not exist.`, 'NOT_FOUND');
    }

    const dup = db
      .prepare(`SELECT movement_id FROM stock_movement WHERE sku = ? AND kind = 'Adjustment' AND event_ref = ?`)
      .get(sku, event_ref);
    if (dup) {
      throw new AppError(
        409,
        `Duplicate adjustment reference "${event_ref}" for ${sku}. Each adjustment must have a unique audit reference.`,
        'DUPLICATE_ADJUSTMENT'
      );
    }

    const oldOnHand = Number(cur.on_hand);
    const reserved = Number(cur.reserved);
    const newOnHand = oldOnHand + delta;

    if (newOnHand < reserved) {
      throw new AppError(
        409,
        `Reservation guard violation: adjusted on-hand (${newOnHand}) cannot be below reserved stock (${reserved} unit(s) held for pending orders).`,
        'BELOW_RESERVED',
        { on_hand: oldOnHand, reserved, requested_delta: delta }
      );
    }

    db.prepare('UPDATE stock_balance SET on_hand = ? WHERE sku = ?').run(newOnHand, sku);
    db.prepare(
      `INSERT INTO stock_movement (sku, kind, delta, event_ref, reason, recorded_at)
       VALUES (?, 'Adjustment', ?, ?, ?, ?)`
    ).run(sku, delta, event_ref, reason, nowIso());

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'StockAdjustment',
      sourceRef: `SKU:${sku}`,
      oldValue: { on_hand: oldOnHand, reserved },
      newValue: { on_hand: newOnHand, reserved, delta, event_ref, reason },
    });

    return { sku, on_hand: newOnHand, reserved, available: newOnHand - reserved };
  });

  const sign = delta > 0 ? `+${delta}` : String(delta);
  res.status(201).json({
    balance,
    message: `Recorded stock adjustment ${sign} unit(s) for ${sku} (ref ${event_ref}).`,
  });
}
