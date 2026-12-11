import bcrypt from 'bcryptjs';
import { getDb, addDaysIso } from './connection.js';

function isoDaysAgo(daysAgo, hour = 10, minute = 15) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hour, minute, 0, 0);
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function seedDatabase(db = getDb()) {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM account').get();
  if (existing.cnt > 0) return false;

  const adminHash = bcrypt.hashSync('Admin@12345', 10);
  const custHash = bcrypt.hashSync('Customer@123', 10);

  // 1. Accounts (single active Administrator matching last-active-admin safeguard in A5 mockup)
  const insertAcc = db.prepare(`
    INSERT INTO account (email, password_hash, display_name, phone, default_address, role, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const khoiId = Number(
    insertAcc.run(
      'khoi.nguyen@manyfans.vn',
      adminHash,
      'Nguyen Minh Khoi',
      '0901 686 868',
      '42 Thao Dien, Thu Duc City, Ho Chi Minh City',
      'Administrator',
      'Active',
      isoDaysAgo(180, 2, 0)
    ).lastInsertRowid
  );

  const quanId = Number(
    insertAcc.run(
      'minhquan@manyfans.vn',
      custHash,
      'Nguyen Minh Quan',
      '0908 123 456',
      'Floor 12, Bitexco Tower, 2 Hai Trieu, District 1, Ho Chi Minh City',
      'Customer',
      'Active',
      isoDaysAgo(95, 4, 30)
    ).lastInsertRowid
  );

  const baoId = Number(
    insertAcc.run(
      'bao.tran@gmail.com',
      custHash,
      'Tran Quoc Bao',
      '0908 412 889',
      '18 Tran Hung Dao, Hoan Kiem District, Hanoi',
      'Customer',
      'Active',
      isoDaysAgo(82, 6, 15)
    ).lastInsertRowid
  );

  insertAcc.run(
    'nguyen.le@studio.vn',
    custHash,
    'Le Thao Nguyen',
    '0912 345 678',
    '27 Vo Van Tan, District 3, Ho Chi Minh City',
    'Customer',
    'Pending',
    isoDaysAgo(9, 8, 20)
  );

  insertAcc.run(
    'nam.dang@outlook.com',
    custHash,
    'Dang Hoang Nam',
    '0933 221 100',
    '55 Bach Dang, Hai Chau District, Da Nang',
    'Customer',
    'Disabled',
    isoDaysAgo(125, 3, 45)
  );

  // 2. Store Policy (dated version v1 matching A6 mockup)
  const shippingRules = {
    defaultFee: 35000,
    areas: [
      { code: 'metro', label: 'Ho Chi Minh City & Hanoi (Inner)', fee: 35000 },
      { code: 'province', label: 'Suburban & Provincial Express', fee: 65000 },
      { code: 'pickup', label: 'Showroom Pickup — 42 Thao Dien', fee: 0 },
    ],
  };

  const policyId = Number(
    db
      .prepare(
        `INSERT INTO store_policy (effective_at, shipping_rules, allow_cod, allow_transfer, return_days)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(isoDaysAgo(60, 0, 0), JSON.stringify(shippingRules), 1, 1, 7).lastInsertRowid
  );

  // 3. Fan Models (6 architectural models matching homepage mockup)
  const insertModel = db.prepare(`
    INSERT INTO fan_model (name, brand, category, power_w, blade_cm, speed_count, features, warranty_months, image_refs, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const models = [
    {
      name: 'ManyFans P1 Pedestal',
      brand: 'ManyFans',
      category: 'Pedestal',
      power_w: 45,
      blade_cm: 40,
      speed_count: 8,
      warranty_months: 24,
      image_refs: ['/images/fan-p1.webp'],
      features: {
        tagline: 'Dual-layer CNC aluminum blades with auto room-temperature speed control.',
        badge: 'Flagship',
        motor: 'Brushless DC · 4.2 W – 45 W',
        noiseMinDb: 14,
        noiseMaxDb: 42,
        airflowM3Min: 52,
        standardPowerW: 4.2,
        batteryHours: null,
        bladeMaterial: 'Dual-layer Anodized 6061 Aluminum',
        throwMeters: 14,
        replacementDays: 30,
        remoteControl: true,
        timer: '12h Timer',
        builtInBattery: false,
      },
      variants: [
        { sku: 'MF-P1-SLV', finish: 'Anodized Silver', colorHex: '#CBD5E1', price: 8900000, onHand: 18, active: 1 },
        { sku: 'MF-P1-BLK', finish: 'Matte Obsidian', colorHex: '#18181B', price: 8900000, onHand: 14, active: 1 },
        { sku: 'MF-P1-WHT', finish: 'Glacier White', colorHex: '#F1F5F9', price: 9100000, onHand: 9, active: 1 },
        { sku: 'MF-P1-G1', finish: 'Gen 1 Brushed (Legacy)', colorHex: '#94A3B8', price: 7950000, onHand: 3, active: 0 },
      ],
    },
    {
      name: 'ManyFans D2 Studio Desk',
      brand: 'ManyFans',
      category: 'Desk',
      power_w: 18,
      blade_cm: 26,
      speed_count: 6,
      warranty_months: 24,
      image_refs: ['/images/fan-d2.webp'],
      features: {
        tagline: '14 dB whisper-quiet operation built for workspaces and studios.',
        badge: 'Ultra Quiet',
        motor: 'Brushless DC · 2.8 W – 18 W',
        noiseMinDb: 14,
        noiseMaxDb: 34,
        airflowM3Min: 24,
        standardPowerW: 2.8,
        batteryHours: null,
        bladeMaterial: 'Precision-milled White Ash & Aluminum',
        throwMeters: 8,
        replacementDays: 30,
        remoteControl: false,
        timer: '8h Timer',
        builtInBattery: false,
      },
      variants: [
        { sku: 'MF-D2-OAK', finish: 'Natural Oak / Silver', colorHex: '#E5DDD0', price: 4200000, onHand: 22, active: 1 },
        { sku: 'MF-D2-BLK', finish: 'Matte Black', colorHex: '#1F2937', price: 4200000, onHand: 11, active: 1 },
      ],
    },
    {
      name: 'ManyFans B3 Cordless',
      brand: 'ManyFans',
      category: 'Rechargeable',
      power_w: 22,
      blade_cm: 30,
      speed_count: 6,
      warranty_months: 24,
      image_refs: ['/images/fan-b3.webp'],
      features: {
        tagline: '10,400 mAh Li-ion battery delivers 24 hours of continuous cordless airflow.',
        badge: 'Cordless',
        motor: 'Brushless DC · 3.5 W – 22 W',
        noiseMinDb: 16,
        noiseMaxDb: 36,
        airflowM3Min: 31,
        standardPowerW: 3.5,
        batteryHours: 24,
        bladeMaterial: 'Matte Polycarbonate Composite',
        throwMeters: 10,
        replacementDays: 30,
        remoteControl: true,
        timer: '8h Timer',
        builtInBattery: true,
      },
      variants: [
        { sku: 'MF-B3-BLK', finish: 'Charcoal Slate', colorHex: '#27272A', price: 5450000, onHand: 16, active: 1 },
        { sku: 'MF-B3-SLV', finish: 'Mist Grey', colorHex: '#94A3B8', price: 5450000, onHand: 6, active: 1 },
      ],
    },
    {
      name: 'ManyFans W4 Wall Mount',
      brand: 'ManyFans',
      category: 'Wall-mounted',
      power_w: 35,
      blade_cm: 35,
      speed_count: 6,
      warranty_months: 24,
      image_refs: ['/images/fan-w4.webp'],
      features: {
        tagline: '120° recessed wall swivel mount with magnetic remote control.',
        badge: 'Architectural',
        motor: 'Brushless DC · 5.1 W – 35 W',
        noiseMinDb: 18,
        noiseMaxDb: 40,
        airflowM3Min: 38,
        standardPowerW: 5.1,
        batteryHours: null,
        bladeMaterial: 'Powder-coated Aluminum Alloy',
        throwMeters: 12,
        replacementDays: 30,
        remoteControl: true,
        timer: '12h Timer',
        builtInBattery: false,
      },
      variants: [
        { sku: 'MF-W4-WHT', finish: 'Matte Chalk', colorHex: '#F3F4F6', price: 4890000, onHand: 5, active: 1 },
        { sku: 'MF-W4-BLK', finish: 'Anodized Graphite', colorHex: '#1E293B', price: 4890000, onHand: 13, active: 1 },
      ],
    },
    {
      name: 'ManyFans C5 Aero Ceiling',
      brand: 'ManyFans',
      category: 'Ceiling',
      power_w: 48,
      blade_cm: 132,
      speed_count: 6,
      warranty_months: 36,
      image_refs: ['/images/fan-c5.webp'],
      features: {
        tagline: '132 cm aerodynamic span with 4-season reversible airflow.',
        badge: 'Flagship',
        motor: 'DC Direct-Drive · 6.5 W – 48 W',
        noiseMinDb: 19,
        noiseMaxDb: 38,
        airflowM3Min: 68,
        standardPowerW: 6.5,
        batteryHours: null,
        bladeMaterial: 'Carved European Oak Airfoil',
        throwMeters: 18,
        replacementDays: 30,
        remoteControl: true,
        timer: '8h Timer',
        builtInBattery: false,
      },
      variants: [
        { sku: 'MF-C5-OAK', finish: 'Warm Oak 52"', colorHex: '#D4A373', price: 11500000, onHand: 15, active: 1 },
        { sku: 'MF-C5-BLK', finish: 'Satin Obsidian 52"', colorHex: '#18181B', price: 11900000, onHand: 12, active: 1 },
      ],
    },
    {
      name: 'ManyFans P2 Compact',
      brand: 'ManyFans',
      category: 'Pedestal',
      power_w: 32,
      blade_cm: 34,
      speed_count: 6,
      warranty_months: 24,
      image_refs: ['/images/fan-p2.webp'],
      features: {
        tagline: 'Compact profile for 15–25 m² bedrooms with 12-hour timer.',
        badge: 'Ultra Quiet',
        motor: 'Brushless DC · 3.6 W – 32 W',
        noiseMinDb: 15,
        noiseMaxDb: 36,
        airflowM3Min: 36,
        standardPowerW: 3.6,
        batteryHours: null,
        bladeMaterial: 'Anodized Aluminum & Matte ABS',
        throwMeters: 11,
        replacementDays: 30,
        remoteControl: true,
        timer: '12h Timer',
        builtInBattery: false,
      },
      variants: [
        { sku: 'MF-P2-WHT', finish: 'Warm Sand', colorHex: '#E7E5E4', price: 6150000, onHand: 19, active: 1 },
        { sku: 'MF-P2-BLK', finish: 'Matte Black', colorHex: '#18181B', price: 6150000, onHand: 10, active: 1 },
      ],
    },
  ];

  const insertVariant = db.prepare(
    'INSERT INTO fan_variant (sku, model_id, options, price, active) VALUES (?, ?, ?, ?, ?)'
  );
  const insertBalance = db.prepare(
    'INSERT INTO stock_balance (sku, on_hand, reserved) VALUES (?, ?, 0)'
  );
  const insertMove = db.prepare(
    `INSERT INTO stock_movement (sku, kind, delta, event_ref, reason, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  for (const m of models) {
    const modelId = Number(
      insertModel.run(
        m.name,
        m.brand,
        m.category,
        m.power_w,
        m.blade_cm,
        m.speed_count,
        JSON.stringify(m.features),
        m.warranty_months,
        JSON.stringify(m.image_refs),
        1
      ).lastInsertRowid
    );
    for (const v of m.variants) {
      insertVariant.run(
        v.sku,
        modelId,
        JSON.stringify({ finish: v.finish, colorHex: v.colorHex }),
        v.price,
        v.active
      );
      insertBalance.run(v.sku, v.onHand);
      insertMove.run(
        v.sku,
        'Receipt',
        v.onHand,
        `REC-2026-INIT-${v.sku}`,
        'Initial Q4 showroom & warehouse opening batch',
        isoDaysAgo(45, 3, 0)
      );
    }
  }

  // Historical stock adjustment entry for Inventory log richness (balance stays consistent)
  db.prepare('UPDATE stock_balance SET on_hand = on_hand - 1 WHERE sku = ?').run('MF-W4-WHT');
  insertMove.run(
    'MF-W4-WHT',
    'Adjustment',
    -1,
    'ADJ-2026-012',
    'Damaged outer carton found during routine cycle count',
    isoDaysAgo(8, 9, 15)
  );

  // 4. Customer default cart (2 items = 13.100.000₫ matching Figma Cart mockup!)
  const quanCartId = Number(
    db.prepare('INSERT INTO cart (customer_id) VALUES (?)').run(quanId).lastInsertRowid
  );
  db.prepare('INSERT INTO cart_item (cart_id, sku, qty) VALUES (?, ?, ?)').run(quanCartId, 'MF-P1-SLV', 1);
  db.prepare('INSERT INTO cart_item (cart_id, sku, qty) VALUES (?, ?, ?)').run(quanCartId, 'MF-D2-BLK', 1);

  // 5. Realistic Sales Orders covering ALL 5 statuses + returns + refunds
  const insOrder = db.prepare(`
    INSERT INTO sales_order (order_no, customer_id, policy_id, placed_at, status, recipient, phone, address, shipping_fee, total)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insItem = db.prepare(
    'INSERT INTO order_item (order_no, sku, description, qty, unit_price) VALUES (?, ?, ?, ?, ?)'
  );
  const insRes = db.prepare(
    'INSERT INTO stock_reservation (order_no, sku, qty, status) VALUES (?, ?, ?, ?)'
  );
  const insEvt = db.prepare(
    'INSERT INTO order_event (order_no, status, event_at, event_ref) VALUES (?, ?, ?, ?)'
  );
  const insPay = db.prepare(`
    INSERT INTO payment (order_no, method, amount_due, received, status, receipt_ref, received_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // Order 1: MF-2026-0851 (Quan) — Awaiting payment (Transfer, Pending) -> active reservation 1x MF-B3-SLV
  const o51Placed = isoDaysAgo(2, 5, 20);
  insOrder.run('MF-2026-0851', quanId, policyId, o51Placed, 'Awaiting payment', 'Nguyen Minh Quan', '0908 123 456', 'Floor 12, Bitexco Tower, 2 Hai Trieu, District 1, Ho Chi Minh City', 35000, 5485000);
  insItem.run('MF-2026-0851', 'MF-B3-SLV', 'ManyFans B3 Cordless — Mist Grey', 1, 5450000);
  insRes.run('MF-2026-0851', 'MF-B3-SLV', 1, 'Active');
  db.prepare('UPDATE stock_balance SET reserved = reserved + 1 WHERE sku = ?').run('MF-B3-SLV');
  insEvt.run('MF-2026-0851', 'Awaiting payment', o51Placed, 'CHECKOUT-TRANSFER');
  insPay.run('MF-2026-0851', 'Transfer', 5485000, 0, 'Pending', null, null);

  // Order 2: MF-2026-0849 (Quan) — Ready for dispatch (Transfer, Paid) -> active reservation 1x MF-C5-OAK
  const o49Placed = isoDaysAgo(3, 3, 10);
  const o49Paid = isoDaysAgo(3, 3, 18);
  insOrder.run('MF-2026-0849', quanId, policyId, o49Placed, 'Ready for dispatch', 'Nguyen Minh Quan', '0908 123 456', 'Floor 12, Bitexco Tower, 2 Hai Trieu, District 1, Ho Chi Minh City', 35000, 11535000);
  insItem.run('MF-2026-0849', 'MF-C5-OAK', 'ManyFans C5 Aero Ceiling — Warm Oak 52"', 1, 11500000);
  insRes.run('MF-2026-0849', 'MF-C5-OAK', 1, 'Active');
  db.prepare('UPDATE stock_balance SET reserved = reserved + 1 WHERE sku = ?').run('MF-C5-OAK');
  insEvt.run('MF-2026-0849', 'Awaiting payment', o49Placed, 'CHECKOUT-TRANSFER');
  insEvt.run('MF-2026-0849', 'Ready for dispatch', o49Paid, 'VCB-20261205-8491');
  insPay.run('MF-2026-0849', 'Transfer', 11535000, 11535000, 'Paid', 'VCB-20261205-8491', o49Paid);

  // Order 3: MF-2026-0845 (Quan) — Dispatched (COD, Pending) -> Consumed reservation
  const o45Placed = isoDaysAgo(6, 7, 0);
  const o45Disp = isoDaysAgo(5, 2, 30);
  insOrder.run('MF-2026-0845', quanId, policyId, o45Placed, 'Dispatched', 'Nguyen Minh Quan', '0908 123 456', '42 Street 12, Thao Dien Ward, Thu Duc City, HCMC', 35000, 9815000);
  insItem.run('MF-2026-0845', 'MF-W4-WHT', 'ManyFans W4 Wall Mount — Matte Chalk', 2, 4890000);
  insRes.run('MF-2026-0845', 'MF-W4-WHT', 2, 'Consumed');
  insEvt.run('MF-2026-0845', 'Ready for dispatch', o45Placed, 'CHECKOUT-COD');
  insEvt.run('MF-2026-0845', 'Dispatched', o45Disp, 'GHTK-88450');
  insPay.run('MF-2026-0845', 'COD', 9815000, 0, 'Pending', null, null);
  insertMove.run('MF-W4-WHT', 'Dispatch', -2, 'MF-2026-0845', 'Dispatched to carrier GHTK-88450', o45Disp);

  // Order 4: MF-2026-0842 (Quan) — Delivered 4 days ago (eligible for C7 Whole-Order Return!)
  const o42Placed = isoDaysAgo(10, 4, 0);
  const o42Paid = isoDaysAgo(10, 4, 12);
  const o42Disp = isoDaysAgo(8, 2, 0);
  const o42Deliv = isoDaysAgo(4, 7, 45);
  insOrder.run('MF-2026-0842', quanId, policyId, o42Placed, 'Delivered', 'Nguyen Minh Quan', '0908 123 456', 'Floor 12, Bitexco Tower, 2 Hai Trieu, District 1, Ho Chi Minh City', 35000, 13135000);
  insItem.run('MF-2026-0842', 'MF-P1-SLV', 'ManyFans P1 Pedestal — Anodized Silver', 1, 8900000);
  insItem.run('MF-2026-0842', 'MF-D2-OAK', 'ManyFans D2 Studio Desk — Natural Oak / Silver', 1, 4200000);
  insRes.run('MF-2026-0842', 'MF-P1-SLV', 1, 'Consumed');
  insRes.run('MF-2026-0842', 'MF-D2-OAK', 1, 'Consumed');
  insEvt.run('MF-2026-0842', 'Awaiting payment', o42Placed, 'CHECKOUT-TRANSFER');
  insEvt.run('MF-2026-0842', 'Ready for dispatch', o42Paid, 'VCB-20261128-8420');
  insEvt.run('MF-2026-0842', 'Dispatched', o42Disp, 'GHTK-88420');
  insEvt.run('MF-2026-0842', 'Delivered', o42Deliv, 'POD-88420');
  insPay.run('MF-2026-0842', 'Transfer', 13135000, 13135000, 'Paid', 'VCB-20261128-8420', o42Paid);
  insertMove.run('MF-P1-SLV', 'Dispatch', -1, 'MF-2026-0842', 'Dispatched to customer', o42Disp);
  insertMove.run('MF-D2-OAK', 'Dispatch', -1, 'MF-2026-0842', 'Dispatched to customer', o42Disp);

  // Order 5: MF-2026-0836 (Quan) — Cancelled paid order BEFORE dispatch -> Pending refund (return_id = NULL)
  const o36Placed = isoDaysAgo(12, 3, 0);
  const o36Paid = isoDaysAgo(12, 3, 5);
  const o36Canc = isoDaysAgo(11, 5, 10);
  insOrder.run('MF-2026-0836', quanId, policyId, o36Placed, 'Cancelled', 'Nguyen Minh Quan', '0908 123 456', 'Floor 12, Bitexco Tower, 2 Hai Trieu, District 1, Ho Chi Minh City', 35000, 6185000);
  insItem.run('MF-2026-0836', 'MF-P2-WHT', 'ManyFans P2 Compact — Warm Sand', 1, 6150000);
  insRes.run('MF-2026-0836', 'MF-P2-WHT', 1, 'Released');
  insEvt.run('MF-2026-0836', 'Awaiting payment', o36Placed, 'CHECKOUT-TRANSFER');
  insEvt.run('MF-2026-0836', 'Ready for dispatch', o36Paid, 'VCB-20261126-8360');
  insEvt.run('MF-2026-0836', 'Cancelled', o36Canc, 'CANCEL-BY-CUSTOMER');
  insPay.run('MF-2026-0836', 'Transfer', 6185000, 6185000, 'Paid', 'VCB-20261126-8360', o36Paid);
  db.prepare(
    `INSERT INTO refund (order_no, return_id, amount_due, paid_amount, status, payout_ref, paid_at)
     VALUES ('MF-2026-0836', NULL, 6185000, 0, 'Pending', NULL, NULL)`
  ).run();

  // Order 6: MF-2026-0841 (Bao) — Delivered COD awaiting collection (A3 COD Collection screen!)
  const o41Placed = isoDaysAgo(7, 4, 0);
  const o41Disp = isoDaysAgo(5, 6, 0);
  const o41Deliv = isoDaysAgo(3, 8, 20);
  insOrder.run('MF-2026-0841', baoId, policyId, o41Placed, 'Delivered', 'Tran Quoc Bao', '0908 412 889', '18 Tran Hung Dao, Hoan Kiem District, Hanoi', 35000, 4925000);
  insItem.run('MF-2026-0841', 'MF-W4-WHT', 'ManyFans W4 Wall Mount — Matte Chalk', 1, 4890000);
  insRes.run('MF-2026-0841', 'MF-W4-WHT', 1, 'Consumed');
  insEvt.run('MF-2026-0841', 'Ready for dispatch', o41Placed, 'CHECKOUT-COD');
  insEvt.run('MF-2026-0841', 'Dispatched', o41Disp, 'GHTK-88412');
  insEvt.run('MF-2026-0841', 'Delivered', o41Deliv, 'POD-88412');
  insPay.run('MF-2026-0841', 'COD', 4925000, 0, 'Pending', null, null);
  insertMove.run('MF-W4-WHT', 'Dispatch', -1, 'MF-2026-0841', 'Dispatched to carrier GHTK-88412', o41Disp);

  // Order 7: MF-2026-0838 (Bao) — Delivered & Paid 18 days ago (recognized sale)
  const o38Placed = isoDaysAgo(21, 5, 0);
  const o38Paid = isoDaysAgo(21, 5, 10);
  const o38Disp = isoDaysAgo(20, 3, 0);
  const o38Deliv = isoDaysAgo(18, 9, 0);
  insOrder.run('MF-2026-0838', baoId, policyId, o38Placed, 'Delivered', 'Tran Quoc Bao', '0908 412 889', '18 Tran Hung Dao, Hoan Kiem District, Hanoi', 35000, 29735000);
  insItem.run('MF-2026-0838', 'MF-P1-BLK', 'ManyFans P1 Pedestal — Matte Obsidian', 2, 8900000);
  insItem.run('MF-2026-0838', 'MF-C5-BLK', 'ManyFans C5 Aero Ceiling — Satin Obsidian 52"', 1, 11900000);
  insRes.run('MF-2026-0838', 'MF-P1-BLK', 2, 'Consumed');
  insRes.run('MF-2026-0838', 'MF-C5-BLK', 1, 'Consumed');
  insEvt.run('MF-2026-0838', 'Awaiting payment', o38Placed, 'CHECKOUT-TRANSFER');
  insEvt.run('MF-2026-0838', 'Ready for dispatch', o38Paid, 'TCB-20261117-8380');
  insEvt.run('MF-2026-0838', 'Dispatched', o38Disp, 'GHTK-88380');
  insEvt.run('MF-2026-0838', 'Delivered', o38Deliv, 'POD-88380');
  insPay.run('MF-2026-0838', 'Transfer', 29735000, 29735000, 'Paid', 'TCB-20261117-8380', o38Paid);
  insertMove.run('MF-P1-BLK', 'Dispatch', -2, 'MF-2026-0838', 'Dispatched to customer', o38Disp);
  insertMove.run('MF-C5-BLK', 'Dispatch', -1, 'MF-2026-0838', 'Dispatched to customer', o38Disp);

  // Order 8: MF-2026-0835 (Bao) — Delivered & COD Paid (references deactivated SKU MF-P1-G1!)
  const o35Placed = isoDaysAgo(16, 2, 0);
  const o35Disp = isoDaysAgo(15, 2, 0);
  const o35Deliv = isoDaysAgo(13, 6, 0);
  const o35Cod = isoDaysAgo(12, 4, 0);
  insOrder.run('MF-2026-0835', baoId, policyId, o35Placed, 'Delivered', 'Tran Quoc Bao', '0908 412 889', '18 Tran Hung Dao, Hoan Kiem District, Hanoi', 35000, 7985000);
  insItem.run('MF-2026-0835', 'MF-P1-G1', 'ManyFans P1 Pedestal — Gen 1 Brushed (Legacy)', 1, 7950000);
  insRes.run('MF-2026-0835', 'MF-P1-G1', 1, 'Consumed');
  insEvt.run('MF-2026-0835', 'Ready for dispatch', o35Placed, 'CHECKOUT-COD');
  insEvt.run('MF-2026-0835', 'Dispatched', o35Disp, 'GHTK-88350');
  insEvt.run('MF-2026-0835', 'Delivered', o35Deliv, 'POD-88350');
  insPay.run('MF-2026-0835', 'COD', 7985000, 7985000, 'Paid', 'COD-GHTK-88350', o35Cod);
  insertMove.run('MF-P1-G1', 'Dispatch', -1, 'MF-2026-0835', 'Dispatched legacy Gen 1 SKU', o35Disp);

  // Order 9: MF-2026-0833 (Bao) — Delivered with open Submitted whole-order return (ready for A4 review!)
  const o33Placed = isoDaysAgo(9, 4, 0);
  const o33Paid = isoDaysAgo(9, 4, 8);
  const o33Disp = isoDaysAgo(7, 3, 0);
  const o33Deliv = isoDaysAgo(5, 5, 30);
  insOrder.run('MF-2026-0833', baoId, policyId, o33Placed, 'Delivered', 'Tran Quoc Bao', '0908 412 889', '18 Tran Hung Dao, Hoan Kiem District, Hanoi', 35000, 9685000);
  insItem.run('MF-2026-0833', 'MF-D2-BLK', 'ManyFans D2 Studio Desk — Matte Black', 1, 4200000);
  insItem.run('MF-2026-0833', 'MF-B3-BLK', 'ManyFans B3 Cordless — Charcoal Slate', 1, 5450000);
  insRes.run('MF-2026-0833', 'MF-D2-BLK', 1, 'Consumed');
  insRes.run('MF-2026-0833', 'MF-B3-BLK', 1, 'Consumed');
  insEvt.run('MF-2026-0833', 'Awaiting payment', o33Placed, 'CHECKOUT-TRANSFER');
  insEvt.run('MF-2026-0833', 'Ready for dispatch', o33Paid, 'VCB-20261129-8330');
  insEvt.run('MF-2026-0833', 'Dispatched', o33Disp, 'GHTK-88330');
  insEvt.run('MF-2026-0833', 'Delivered', o33Deliv, 'POD-88330');
  insPay.run('MF-2026-0833', 'Transfer', 9685000, 9685000, 'Paid', 'VCB-20261129-8330', o33Paid);
  insertMove.run('MF-D2-BLK', 'Dispatch', -1, 'MF-2026-0833', 'Dispatched to customer', o33Disp);
  insertMove.run('MF-B3-BLK', 'Dispatch', -1, 'MF-2026-0833', 'Dispatched to customer', o33Disp);
  db.prepare(`
    INSERT INTO return_request (order_no, reason, evidence_refs, submitted_at, status, decision_note, decided_at, case_slot)
    VALUES (?, ?, ?, ?, 'Submitted', NULL, NULL, 1)
  `).run(
    'MF-2026-0833',
    'Studio desk color tone does not match walnut furniture; both units remain unopened in original packaging.',
    JSON.stringify([{ name: 'unopened_cartons_0833.jpg', note: 'Factory seal intact' }]),
    isoDaysAgo(2, 9, 0)
  );

  // Order 10: MF-2026-0830 (Bao) — Completed whole-order return + Refunded (shows in A7 reports!)
  const o30Placed = isoDaysAgo(25, 3, 0);
  const o30Paid = isoDaysAgo(25, 3, 15);
  const o30Disp = isoDaysAgo(24, 2, 0);
  const o30Deliv = isoDaysAgo(22, 6, 0);
  const o30RetSub = isoDaysAgo(20, 4, 0);
  const o30RetDec = isoDaysAgo(19, 3, 0);
  const o30RetInsp = isoDaysAgo(17, 5, 0);
  const o30RefPaid = isoDaysAgo(16, 7, 0);
  insOrder.run('MF-2026-0830', baoId, policyId, o30Placed, 'Delivered', 'Tran Quoc Bao', '0908 412 889', '18 Tran Hung Dao, Hoan Kiem District, Hanoi', 35000, 8935000);
  insItem.run('MF-2026-0830', 'MF-P1-SLV', 'ManyFans P1 Pedestal — Anodized Silver', 1, 8900000);
  insRes.run('MF-2026-0830', 'MF-P1-SLV', 1, 'Consumed');
  insEvt.run('MF-2026-0830', 'Awaiting payment', o30Placed, 'CHECKOUT-TRANSFER');
  insEvt.run('MF-2026-0830', 'Ready for dispatch', o30Paid, 'VCB-20261113-8300');
  insEvt.run('MF-2026-0830', 'Dispatched', o30Disp, 'GHTK-88300');
  insEvt.run('MF-2026-0830', 'Delivered', o30Deliv, 'POD-88300');
  insPay.run('MF-2026-0830', 'Transfer', 8935000, 8935000, 'Paid', 'VCB-20261113-8300', o30Paid);
  insertMove.run('MF-P1-SLV', 'Dispatch', -1, 'MF-2026-0830', 'Dispatched to customer', o30Disp);

  const ret30Id = Number(
    db.prepare(`
      INSERT INTO return_request (order_no, reason, evidence_refs, submitted_at, status, decision_note, decided_at, case_slot)
      VALUES (?, ?, ?, ?, 'Inspected', ?, ?, 1)
    `).run(
      'MF-2026-0830',
      'Faint oscillation hum observed on speed 1 in quiet recording studio.',
      JSON.stringify([{ name: 'audio_clip_0830.mp4', note: 'Measured at 1m distance' }]),
      o30RetSub,
      'Approved within 7-day return window for acoustic bench check.',
      o30RetDec
    ).lastInsertRowid
  );
  db.prepare(`
    INSERT INTO return_inspection (return_id, order_no, sku, received_qty, saleable_qty, checked_at)
    VALUES (?, 'MF-2026-0830', 'MF-P1-SLV', 1, 1, ?)
  `).run(ret30Id, o30RetInsp);
  insertMove.run('MF-P1-SLV', 'Return', 1, `RET-${ret30Id}`, 'Whole-order return passed QC and restocked', o30RetInsp);
  db.prepare(`
    INSERT INTO refund (order_no, return_id, amount_due, paid_amount, status, payout_ref, paid_at)
    VALUES ('MF-2026-0830', ?, 8935000, 8935000, 'Refunded', 'REF-VCB-992030', ?)
  `).run(ret30Id, o30RefPaid);

  // 6. Seed Audit Trail entries (visible in A1 Price & Status Audit Log!)
  const insAudit = db.prepare(`
    INSERT INTO audit_entry (actor_id, event_at, action, source_ref, old_value, new_value)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insAudit.run(
    khoiId,
    isoDaysAgo(14, 7, 22),
    'PriceChanged',
    'SKU:MF-C5-OAK',
    JSON.stringify({ price: 11200000 }),
    JSON.stringify({ price: 11500000, note: 'Adjusted for European oak blade finishing cost' })
  );
  insAudit.run(
    khoiId,
    isoDaysAgo(19, 2, 15),
    'PriceChanged',
    'SKU:MF-P1-SLV',
    JSON.stringify({ price: 8500000 }),
    JSON.stringify({ price: 8900000, note: 'Series 04 CNC aluminum motor revision' })
  );
  insAudit.run(
    khoiId,
    isoDaysAgo(24, 9, 40),
    'StatusChanged',
    'SKU:MF-P1-G1',
    JSON.stringify({ active: true }),
    JSON.stringify({ active: false, note: 'Discontinued Gen 1, preserved past order records' })
  );
  insAudit.run(
    null,
    isoDaysAgo(3, 3, 18),
    'TransferVerified',
    'ORDER:MF-2026-0849',
    JSON.stringify({ status: 'Awaiting payment' }),
    JSON.stringify({ status: 'Ready for dispatch', receipt_ref: 'VCB-20261205-8491', amount: 11535000 })
  );

  // Welcome notice in dev_email_outbox so Email Service sandbox isn't empty on first open
  db.prepare(`
    INSERT INTO dev_email_outbox (to_email, subject, purpose, action_url, body_text, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'Sent', ?)
  `).run(
    'minhquan@manyfans.vn',
    'ManyFans — Order MF-2026-0849 payment verified',
    'OrderConfirmation',
    '/orders',
    'Your bank transfer of 11.535.000₫ (ref VCB-20261205-8491) has been verified. Order MF-2026-0849 is Ready for dispatch.',
    o49Paid
  );

  return true;
}
