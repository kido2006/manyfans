import { getDb, nowIso } from '../db/connection.js';
import { parseJson } from '../utils/errors.js';

export function getActivePolicy(db = getDb()) {
  const row = db
    .prepare(
      `SELECT * FROM store_policy
       WHERE effective_at <= ?
       ORDER BY effective_at DESC, policy_id DESC
       LIMIT 1`
    )
    .get(nowIso());

  const fallback =
    row ||
    db
      .prepare('SELECT * FROM store_policy ORDER BY effective_at DESC, policy_id DESC LIMIT 1')
      .get();

  if (!fallback) return null;
  return formatPolicy(fallback);
}

export function formatPolicy(row) {
  const shippingRules = parseJson(row.shipping_rules, { defaultFee: 35000, areas: [] });
  return {
    policy_id: Number(row.policy_id),
    effective_at: row.effective_at,
    shipping_rules: shippingRules,
    allow_cod: Boolean(row.allow_cod),
    allow_transfer: Boolean(row.allow_transfer),
    return_days: Number(row.return_days),
  };
}
