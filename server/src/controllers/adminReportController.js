import { getDb } from '../db/connection.js';
import { AppError, parseJson, toCsv } from '../utils/errors.js';

function parseDateBounds(query) {
  const now = new Date();
  const defaultTo = now.toISOString().slice(0, 10);
  const fromDate = new Date(now.getTime() - 30 * 86400 * 1000);
  const defaultFrom = fromDate.toISOString().slice(0, 10);

  const from = String(query.from || defaultFrom).trim();
  const to = String(query.to || defaultTo).trim();
  const thresholdRaw = query.threshold !== undefined && query.threshold !== '' ? Number(query.threshold) : 10;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new AppError(400, 'Dates must be in YYYY-MM-DD format.', 'INVALID_DATE');
  }
  if (from > to) {
    throw new AppError(400, 'Start date ("from") cannot be later than end date ("to").', 'INVALID_DATE_RANGE');
  }
  if (!Number.isFinite(thresholdRaw) || thresholdRaw < 0) {
    throw new AppError(400, 'Low-stock threshold must be zero or a positive number.', 'INVALID_THRESHOLD');
  }

  return {
    from,
    to,
    fromIso: `${from}T00:00:00Z`,
    toIso: `${to}T23:59:59Z`,
    threshold: Math.floor(thresholdRaw),
  };
}

function computeReports(db, { from, to, fromIso, toIso, threshold }) {
  // 1. Recognized Gross Sales: Paid AND Delivered, counted ONCE including shipping,
  //    recognized at the LATER of payment.received_at and Delivered order_event.event_at!
  const recognizedOrders = db
    .prepare(
      `SELECT o.order_no, o.recipient, o.placed_at, o.shipping_fee, o.total,
              p.method, p.received, p.received_at, p.receipt_ref,
              de.event_at AS delivered_at,
              CASE WHEN p.received_at >= de.event_at THEN p.received_at ELSE de.event_at END AS recognized_at
       FROM sales_order o
       JOIN payment p ON p.order_no = o.order_no AND p.status = 'Paid'
       JOIN order_event de ON de.order_no = o.order_no AND de.status = 'Delivered'
       WHERE (CASE WHEN p.received_at >= de.event_at THEN p.received_at ELSE de.event_at END)
             BETWEEN ? AND ?
       ORDER BY recognized_at DESC`
    )
    .all(fromIso, toIso)
    .map((r) => ({
      order_no: r.order_no,
      recipient: r.recipient,
      method: r.method,
      shipping_fee: Number(r.shipping_fee),
      total: Number(r.total),
      received_at: r.received_at,
      delivered_at: r.delivered_at,
      recognized_at: r.recognized_at,
    }));

  const grossSales = recognizedOrders.reduce((s, r) => s + r.total, 0);

  // 2. Completed Refunds on Recognized Sales (return_id IS NOT NULL) paid in period
  const recognizedRefunds = db
    .prepare(
      `SELECT rf.order_no, rf.return_id, rf.paid_amount, rf.payout_ref, rf.paid_at, o.recipient
       FROM refund rf
       JOIN sales_order o ON o.order_no = rf.order_no
       WHERE rf.status = 'Refunded'
         AND rf.return_id IS NOT NULL
         AND rf.paid_at BETWEEN ? AND ?
       ORDER BY rf.paid_at DESC`
    )
    .all(fromIso, toIso)
    .map((r) => ({
      order_no: r.order_no,
      return_id: Number(r.return_id),
      recipient: r.recipient,
      paid_amount: Number(r.paid_amount),
      payout_ref: r.payout_ref,
      paid_at: r.paid_at,
    }));

  const completedRefunds = recognizedRefunds.reduce((s, r) => s + r.paid_amount, 0);

  // Pre-dispatch cancellation refunds (EXCLUDED from net revenue deduction per A7 rule!)
  const excludedCancelRefunds = db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(paid_amount), 0) AS total
       FROM refund
       WHERE status = 'Refunded' AND return_id IS NULL AND paid_at BETWEEN ? AND ?`
    )
    .get(fromIso, toIso);

  const netRevenue = grossSales - completedRefunds;

  // Revenue by SKU (from recognized sales in period — merchandising view)
  const revenueBySku = db
    .prepare(
      `SELECT oi.sku, m.name AS model_name, v.options,
              SUM(oi.qty) AS units_sold,
              SUM(oi.qty * oi.unit_price) AS line_revenue,
              COALESCE(sb.on_hand, 0) - COALESCE(sb.reserved, 0) AS available,
              v.active AS v_active, m.active AS m_active
       FROM order_item oi
       JOIN sales_order o ON o.order_no = oi.order_no
       JOIN payment p ON p.order_no = o.order_no AND p.status = 'Paid'
       JOIN order_event de ON de.order_no = o.order_no AND de.status = 'Delivered'
       JOIN fan_variant v ON v.sku = oi.sku
       JOIN fan_model m ON m.model_id = v.model_id
       LEFT JOIN stock_balance sb ON sb.sku = oi.sku
       WHERE (CASE WHEN p.received_at >= de.event_at THEN p.received_at ELSE de.event_at END)
             BETWEEN ? AND ?
       GROUP BY oi.sku
       ORDER BY line_revenue DESC`
    )
    .all(fromIso, toIso)
    .map((r) => ({
      sku: r.sku,
      model_name: r.model_name,
      finish: parseJson(r.options, {}).finish || '',
      units_sold: Number(r.units_sold),
      line_revenue: Number(r.line_revenue),
      available: Number(r.available),
      active: Boolean(r.v_active) && Boolean(r.m_active),
    }));

  // 3. Orders placed in period grouped by current status
  const statuses = ['Awaiting payment', 'Ready for dispatch', 'Dispatched', 'Delivered', 'Cancelled'];
  const statusRows = db
    .prepare(
      `SELECT status, COUNT(*) AS order_count, COALESCE(SUM(total), 0) AS total_value
       FROM sales_order
       WHERE placed_at BETWEEN ? AND ?
       GROUP BY status`
    )
    .all(fromIso, toIso);
  const statusMap = new Map(statusRows.map((r) => [r.status, r]));
  const ordersByStatus = statuses.map((st) => {
    const r = statusMap.get(st);
    return {
      status: st,
      order_count: r ? Number(r.order_count) : 0,
      total_value: r ? Number(r.total_value) : 0,
    };
  });

  // 4. Current Stock by SKU with low-stock threshold flag
  const stockBySku = db
    .prepare(
      `SELECT v.sku, v.price, v.active AS v_active, v.options,
              m.name AS model_name, m.category, m.active AS m_active,
              COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved,
              COALESCE((
                SELECT SUM(oi.qty) FROM order_item oi
                JOIN sales_order o ON o.order_no = oi.order_no
                JOIN payment p ON p.order_no = o.order_no AND p.status = 'Paid'
                JOIN order_event de ON de.order_no = o.order_no AND de.status = 'Delivered'
                WHERE oi.sku = v.sku
                  AND (CASE WHEN p.received_at >= de.event_at THEN p.received_at ELSE de.event_at END) BETWEEN ? AND ?
              ), 0) AS units_sold,
              COALESCE((
                SELECT SUM(oi.qty * oi.unit_price) FROM order_item oi
                JOIN sales_order o ON o.order_no = oi.order_no
                JOIN payment p ON p.order_no = o.order_no AND p.status = 'Paid'
                JOIN order_event de ON de.order_no = o.order_no AND de.status = 'Delivered'
                WHERE oi.sku = v.sku
                  AND (CASE WHEN p.received_at >= de.event_at THEN p.received_at ELSE de.event_at END) BETWEEN ? AND ?
              ), 0) AS sku_revenue
       FROM fan_variant v
       JOIN fan_model m ON m.model_id = v.model_id
       LEFT JOIN stock_balance sb ON sb.sku = v.sku
       ORDER BY (COALESCE(sb.on_hand, 0) - COALESCE(sb.reserved, 0)) ASC, v.sku ASC`
    )
    .all(fromIso, toIso, fromIso, toIso)
    .map((r) => {
      const onHand = Number(r.on_hand);
      const reserved = Number(r.reserved);
      const available = onHand - reserved;
      const active = Boolean(r.v_active) && Boolean(r.m_active);
      return {
        sku: r.sku,
        model_name: r.model_name,
        finish: parseJson(r.options, {}).finish || '',
        category: r.category,
        price: Number(r.price),
        active,
        on_hand: onHand,
        reserved,
        available,
        units_sold: Number(r.units_sold),
        sku_revenue: Number(r.sku_revenue),
        alert: !active ? 'Deactivated' : available <= threshold ? 'Low stock' : 'Healthy',
      };
    });

  return {
    filters: { from, to, threshold },
    sales: {
      gross_sales: grossSales,
      completed_refunds: completedRefunds,
      net_revenue: netRevenue,
      recognized_order_count: recognizedOrders.length,
      refund_count: recognizedRefunds.length,
      excluded_cancellation_refunds: {
        count: Number(excludedCancelRefunds.cnt),
        total: Number(excludedCancelRefunds.total),
      },
      recognized_orders: recognizedOrders,
      recognized_refunds: recognizedRefunds,
      revenue_by_sku: revenueBySku,
    },
    orders_by_status: ordersByStatus,
    total_orders_in_period: ordersByStatus.reduce((s, r) => s + r.order_count, 0),
    stock_by_sku: stockBySku,
    low_stock_count: stockBySku.filter((s) => s.alert === 'Low stock').length,
  };
}

/**
 * A7 Get full sales, orders-by-status, and stock reports
 */
export async function getReports(req, res) {
  const bounds = parseDateBounds(req.query);
  const data = computeReports(getDb(), bounds);
  res.json(data);
}

/**
 * A7 Export report CSV
 */
export async function exportReportCsv(req, res) {
  const bounds = parseDateBounds(req.query);
  const type = String(req.query.type || 'stock');
  const data = computeReports(getDb(), bounds);

  let csv = '';
  let filename = `manyfans-report-${type}-${bounds.from}-to-${bounds.to}.csv`;

  if (type === 'sales') {
    csv = toCsv(
      ['Order No', 'Recipient', 'Method', 'Shipping Fee (VND)', 'Total (VND)', 'Delivered At', 'Paid At', 'Recognized At'],
      data.sales.recognized_orders.map((o) => [
        o.order_no,
        o.recipient,
        o.method,
        o.shipping_fee,
        o.total,
        o.delivered_at,
        o.received_at,
        o.recognized_at,
      ])
    );
  } else if (type === 'orders') {
    csv = toCsv(
      ['Status', 'Order Count', 'Total Value (VND)'],
      data.orders_by_status.map((r) => [r.status, r.order_count, r.total_value])
    );
  } else {
    csv = toCsv(
      ['SKU', 'Model', 'Finish', 'Category', 'Units Sold', 'Recognized SKU Revenue (VND)', 'On-hand', 'Reserved', 'Available', 'Status'],
      data.stock_by_sku.map((s) => [
        s.sku,
        s.model_name,
        s.finish,
        s.category,
        s.units_sold,
        s.sku_revenue,
        s.on_hand,
        s.reserved,
        s.available,
        s.alert,
      ])
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}
