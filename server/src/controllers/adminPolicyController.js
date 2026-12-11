import { z } from 'zod';
import { getDb, withTransaction, nowIso } from '../db/connection.js';
import { formatPolicy, getActivePolicy } from '../services/policyService.js';
import { logAudit } from '../services/auditService.js';
import { AppError } from '../utils/errors.js';

const areaSchema = z.object({
  code: z.string().trim().min(1).max(30),
  label: z.string().trim().min(2).max(120),
  fee: z.number().int().min(0, 'Shipping fee cannot be negative.'),
});

const policySchema = z.object({
  default_fee: z.number().int().min(0, 'Standard delivery fee cannot be negative.'),
  areas: z.array(areaSchema).min(1).optional(),
  return_days: z.number().int().min(0, 'Return window cannot be negative.').max(365),
  allow_cod: z.boolean(),
  allow_transfer: z.boolean(),
});

/**
 * A6 View current store policy + full dated version history
 */
export async function listPolicies(_req, res) {
  const db = getDb();
  const active = getActivePolicy(db);
  const history = db
    .prepare('SELECT * FROM store_policy ORDER BY effective_at DESC, policy_id DESC LIMIT 20')
    .all()
    .map(formatPolicy);

  res.json({ active, history });
}

/**
 * A6 Publish a NEW dated store_policy version (existing orders keep their original policy_id!)
 */
export async function publishPolicy(req, res) {
  const parsed = policySchema.safeParse({
    default_fee: Number(req.body?.default_fee),
    areas: req.body?.areas,
    return_days: Number(req.body?.return_days),
    allow_cod: Boolean(req.body?.allow_cod),
    allow_transfer: Boolean(req.body?.allow_transfer),
  });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const { default_fee, areas, return_days, allow_cod, allow_transfer } = parsed.data;
  if (!allow_cod && !allow_transfer) {
    throw new AppError(
      400,
      'Each store policy must enable at least one payment method (COD or Bank transfer).',
      'NO_PAYMENT_METHOD'
    );
  }

  const created = withTransaction((db) => {
    const prev = getActivePolicy(db);
    const nextAreas =
      areas && areas.length > 0
        ? areas
        : (prev?.shipping_rules?.areas || []).map((a, idx) =>
            idx === 0 ? { ...a, fee: default_fee } : a
          );

    const shippingRules = {
      defaultFee: default_fee,
      areas:
        nextAreas.length > 0
          ? nextAreas
          : [{ code: 'standard', label: 'Standard Nationwide Delivery', fee: default_fee }],
    };

    // Ensure unique effective_at even if published twice within the same second
    let effectiveAt = nowIso();
    const clash = db.prepare('SELECT policy_id FROM store_policy WHERE effective_at = ?').get(effectiveAt);
    if (clash) {
      effectiveAt = new Date(Date.now() + 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    }

    const policyId = Number(
      db
        .prepare(
          `INSERT INTO store_policy (effective_at, shipping_rules, allow_cod, allow_transfer, return_days)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(effectiveAt, JSON.stringify(shippingRules), allow_cod ? 1 : 0, allow_transfer ? 1 : 0, return_days)
        .lastInsertRowid
    );

    const fresh = formatPolicy(db.prepare('SELECT * FROM store_policy WHERE policy_id = ?').get(policyId));

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'PolicyPublished',
      sourceRef: `POLICY:${policyId}`,
      oldValue: prev
        ? {
            policy_id: prev.policy_id,
            defaultFee: prev.shipping_rules?.defaultFee,
            return_days: prev.return_days,
            allow_cod: prev.allow_cod,
            allow_transfer: prev.allow_transfer,
          }
        : null,
      newValue: {
        policy_id: policyId,
        defaultFee: default_fee,
        return_days,
        allow_cod,
        allow_transfer,
      },
    });

    return fresh;
  });

  res.status(201).json({
    policy: created,
    message: `Published policy version #${created.policy_id}. Applies to future orders only; existing orders keep their original snapshot.`,
  });
}
