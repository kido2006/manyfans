import { z } from 'zod';
import { getDb, withTransaction } from '../db/connection.js';
import { AppError, parseJson } from '../utils/errors.js';

const addItemSchema = z.object({
  sku: z.string().trim().min(1, 'SKU is required.').max(40),
  qty: z.number().int().min(1, 'Quantity must be at least 1.').max(99).default(1),
});

const updateItemSchema = z.object({
  qty: z.number().int().min(0, 'Quantity cannot be negative.').max(99),
});

function ensureCartId(db, customerId) {
  const existing = db.prepare('SELECT cart_id FROM cart WHERE customer_id = ?').get(customerId);
  if (existing) return Number(existing.cart_id);
  return Number(db.prepare('INSERT INTO cart (customer_id) VALUES (?)').run(customerId).lastInsertRowid);
}

export function buildCartPayload(db, customerId) {
  const cartRow = db.prepare('SELECT cart_id FROM cart WHERE customer_id = ?').get(customerId);
  if (!cartRow) {
    return { items: [], itemCount: 0, subtotal: 0, hasIssues: false };
  }

  const rows = db
    .prepare(
      `SELECT ci.sku, ci.qty,
              v.price, v.active AS variant_active, v.options,
              m.model_id, m.name AS model_name, m.category, m.active AS model_active, m.image_refs,
              COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved
       FROM cart_item ci
       JOIN fan_variant v ON v.sku = ci.sku
       JOIN fan_model m ON m.model_id = v.model_id
       LEFT JOIN stock_balance sb ON sb.sku = v.sku
       WHERE ci.cart_id = ?
       ORDER BY m.model_id ASC, ci.sku ASC`
    )
    .all(cartRow.cart_id);

  let subtotal = 0;
  let itemCount = 0;
  let hasIssues = false;

  const items = rows.map((r) => {
    const qty = Number(r.qty);
    const price = Number(r.price);
    const available = Math.max(0, Number(r.on_hand) - Number(r.reserved));
    const isActive = Boolean(r.variant_active) && Boolean(r.model_active);
    const options = parseJson(r.options, {});
    const images = parseJson(r.image_refs, []);

    let issue = null;
    if (!isActive) {
      issue = 'This variant has been deactivated and must be removed before checkout.';
      hasIssues = true;
    } else if (qty > available) {
      issue = available === 0 ? 'Currently out of stock.' : `Only ${available} unit(s) available.`;
      hasIssues = true;
    }

    const lineTotal = price * qty;
    subtotal += lineTotal;
    itemCount += qty;

    return {
      sku: r.sku,
      model_id: Number(r.model_id),
      model_name: r.model_name,
      category: r.category,
      finish: options.finish || 'Standard',
      colorHex: options.colorHex || '#94A3B8',
      image: images[0] || '/images/fan-p1.webp',
      qty,
      unit_price: price,
      line_total: lineTotal,
      available,
      active: isActive,
      issue,
    };
  });

  return { items, itemCount, subtotal, hasIssues };
}

/**
 * C3 View cart (C_CartControl.getCart)
 */
export async function getCart(req, res) {
  const db = getDb();
  res.json(buildCartPayload(db, req.user.account_id));
}

/**
 * C3 Add item to cart (does NOT reserve stock — reserved at checkout S2!)
 */
export async function addCartItem(req, res) {
  const parsed = addItemSchema.safeParse({
    sku: req.body?.sku,
    qty: req.body?.qty === undefined ? 1 : Number(req.body.qty),
  });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const { sku, qty } = parsed.data;

  const payload = withTransaction((db) => {
    const variant = db
      .prepare(
        `SELECT v.sku, v.active AS v_active, m.active AS m_active,
                COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved
         FROM fan_variant v
         JOIN fan_model m ON m.model_id = v.model_id
         LEFT JOIN stock_balance sb ON sb.sku = v.sku
         WHERE v.sku = ?`
      )
      .get(sku);

    if (!variant || !variant.v_active || !variant.m_active) {
      throw new AppError(404, 'Selected fan variant is unavailable for sale.', 'VARIANT_UNAVAILABLE');
    }

    const available = Math.max(0, Number(variant.on_hand) - Number(variant.reserved));
    const cartId = ensureCartId(db, req.user.account_id);
    const current = db
      .prepare('SELECT qty FROM cart_item WHERE cart_id = ? AND sku = ?')
      .get(cartId, sku);
    const nextQty = (current ? Number(current.qty) : 0) + qty;

    if (nextQty > available) {
      throw new AppError(
        409,
        available === 0
          ? `SKU ${sku} is currently out of stock.`
          : `Only ${available} unit(s) of ${sku} are available (${current ? current.qty : 0} already in your cart).`,
        'INSUFFICIENT_STOCK',
        { sku, available }
      );
    }

    if (current) {
      db.prepare('UPDATE cart_item SET qty = ? WHERE cart_id = ? AND sku = ?').run(nextQty, cartId, sku);
    } else {
      db.prepare('INSERT INTO cart_item (cart_id, sku, qty) VALUES (?, ?, ?)').run(cartId, sku, nextQty);
    }

    return buildCartPayload(db, req.user.account_id);
  });

  res.json(payload);
}

/**
 * C3 Update item quantity in cart (qty = 0 removes line)
 */
export async function updateCartItem(req, res) {
  const sku = String(req.params.sku || '').trim();
  const parsed = updateItemSchema.safeParse({ qty: Number(req.body?.qty) });
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  const { qty } = parsed.data;

  const payload = withTransaction((db) => {
    const cartRow = db.prepare('SELECT cart_id FROM cart WHERE customer_id = ?').get(req.user.account_id);
    if (!cartRow) {
      throw new AppError(404, 'Cart item not found.');
    }

    if (qty === 0) {
      db.prepare('DELETE FROM cart_item WHERE cart_id = ? AND sku = ?').run(cartRow.cart_id, sku);
      return buildCartPayload(db, req.user.account_id);
    }

    const variant = db
      .prepare(
        `SELECT v.active AS v_active, m.active AS m_active,
                COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved
         FROM fan_variant v
         JOIN fan_model m ON m.model_id = v.model_id
         LEFT JOIN stock_balance sb ON sb.sku = v.sku
         WHERE v.sku = ?`
      )
      .get(sku);

    if (!variant || !variant.v_active || !variant.m_active) {
      throw new AppError(409, 'This variant is no longer active. Please remove it from your cart.');
    }

    const available = Math.max(0, Number(variant.on_hand) - Number(variant.reserved));
    if (qty > available) {
      throw new AppError(
        409,
        `Requested quantity (${qty}) exceeds available stock (${available}) for ${sku}.`,
        'INSUFFICIENT_STOCK',
        { sku, available }
      );
    }

    const resUpd = db
      .prepare('UPDATE cart_item SET qty = ? WHERE cart_id = ? AND sku = ?')
      .run(qty, cartRow.cart_id, sku);
    if (resUpd.changes === 0) {
      throw new AppError(404, 'Cart item not found.');
    }

    return buildCartPayload(db, req.user.account_id);
  });

  res.json(payload);
}

/**
 * C3 Remove item from cart
 */
export async function removeCartItem(req, res) {
  const sku = String(req.params.sku || '').trim();
  const db = getDb();
  const cartRow = db.prepare('SELECT cart_id FROM cart WHERE customer_id = ?').get(req.user.account_id);
  if (cartRow) {
    db.prepare('DELETE FROM cart_item WHERE cart_id = ? AND sku = ?').run(cartRow.cart_id, sku);
  }
  res.json(buildCartPayload(db, req.user.account_id));
}
