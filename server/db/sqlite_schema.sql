-- ManyFans (Electric Fan Store Website)
-- Exact 19-table relational schema matching Section 4.3.2 of ManyFans_Design_Report_Updated.docx
-- Dialect: SQLite (Node.js built-in node:sqlite)

PRAGMA foreign_keys = ON;

-- 1. account
CREATE TABLE IF NOT EXISTS account (
  account_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  email           TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash   TEXT    NOT NULL,
  display_name    TEXT    NOT NULL,
  phone           TEXT,
  default_address TEXT,
  role            TEXT    NOT NULL CHECK (role IN ('Customer', 'Administrator')),
  status          TEXT    NOT NULL CHECK (status IN ('Pending', 'Active', 'Disabled')),
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- 2. account_token (SHA-256 32-byte digest stored as BLOB)
CREATE TABLE IF NOT EXISTS account_token (
  token_hash BLOB    PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES account(account_id) ON DELETE CASCADE,
  purpose    TEXT    NOT NULL CHECK (purpose IN ('VerifyEmail', 'ResetPassword')),
  expires_at TEXT    NOT NULL,
  used_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_account_token_account ON account_token(account_id, purpose);

-- 3. account_session (SHA-256 32-byte digest stored as BLOB)
CREATE TABLE IF NOT EXISTS account_session (
  session_key BLOB    PRIMARY KEY,
  account_id  INTEGER NOT NULL REFERENCES account(account_id) ON DELETE CASCADE,
  expires_at  TEXT    NOT NULL,
  revoked_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_account_session_account ON account_session(account_id);

-- 4. fan_model
CREATE TABLE IF NOT EXISTS fan_model (
  model_id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT    NOT NULL,
  brand           TEXT    NOT NULL,
  category        TEXT    NOT NULL CHECK (category IN ('Pedestal', 'Desk', 'Wall-mounted', 'Ceiling', 'Rechargeable')),
  power_w         REAL    NOT NULL CHECK (power_w > 0),
  blade_cm        REAL    CHECK (blade_cm IS NULL OR blade_cm > 0),
  speed_count     INTEGER NOT NULL CHECK (speed_count >= 1),
  features        TEXT    NOT NULL DEFAULT '{}', -- JSON
  warranty_months INTEGER NOT NULL CHECK (warranty_months >= 0),
  image_refs      TEXT    NOT NULL DEFAULT '[]', -- JSON
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

-- 5. fan_variant
CREATE TABLE IF NOT EXISTS fan_variant (
  sku      TEXT    PRIMARY KEY,
  model_id INTEGER NOT NULL REFERENCES fan_model(model_id),
  options  TEXT    NOT NULL DEFAULT '{}', -- JSON (finish, colorHex)
  price    INTEGER NOT NULL CHECK (price >= 0), -- VND integer
  active   INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE INDEX IF NOT EXISTS idx_fan_variant_model ON fan_variant(model_id);

-- 6. stock_balance
CREATE TABLE IF NOT EXISTS stock_balance (
  sku      TEXT    PRIMARY KEY REFERENCES fan_variant(sku),
  on_hand  INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand)
);

-- 7. stock_movement (idempotent per sku + kind + event_ref)
CREATE TABLE IF NOT EXISTS stock_movement (
  movement_id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku         TEXT    NOT NULL REFERENCES fan_variant(sku),
  kind        TEXT    NOT NULL CHECK (kind IN ('Receipt', 'Adjustment', 'Dispatch', 'Return')),
  delta       INTEGER NOT NULL CHECK (delta != 0),
  event_ref   TEXT    NOT NULL,
  reason      TEXT,
  recorded_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (sku, kind, event_ref)
);
CREATE INDEX IF NOT EXISTS idx_stock_movement_sku ON stock_movement(sku, recorded_at DESC);

-- 8. cart
CREATE TABLE IF NOT EXISTS cart (
  cart_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL UNIQUE REFERENCES account(account_id) ON DELETE CASCADE
);

-- 9. cart_item
CREATE TABLE IF NOT EXISTS cart_item (
  cart_id INTEGER NOT NULL REFERENCES cart(cart_id) ON DELETE CASCADE,
  sku     TEXT    NOT NULL REFERENCES fan_variant(sku),
  qty     INTEGER NOT NULL CHECK (qty > 0),
  PRIMARY KEY (cart_id, sku)
);

-- 10. store_policy (versioned snapshots)
CREATE TABLE IF NOT EXISTS store_policy (
  policy_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  effective_at   TEXT    NOT NULL UNIQUE,
  shipping_rules TEXT    NOT NULL, -- JSON
  allow_cod      INTEGER NOT NULL CHECK (allow_cod IN (0, 1)),
  allow_transfer INTEGER NOT NULL CHECK (allow_transfer IN (0, 1)),
  return_days    INTEGER NOT NULL CHECK (return_days >= 0),
  CHECK (allow_cod = 1 OR allow_transfer = 1)
);

-- 11. sales_order
CREATE TABLE IF NOT EXISTS sales_order (
  order_no     TEXT    PRIMARY KEY,
  customer_id  INTEGER NOT NULL REFERENCES account(account_id),
  policy_id    INTEGER NOT NULL REFERENCES store_policy(policy_id),
  placed_at    TEXT    NOT NULL,
  status       TEXT    NOT NULL CHECK (status IN ('Awaiting payment', 'Ready for dispatch', 'Dispatched', 'Delivered', 'Cancelled')),
  recipient    TEXT    NOT NULL,
  phone        TEXT    NOT NULL,
  address      TEXT    NOT NULL,
  shipping_fee INTEGER NOT NULL CHECK (shipping_fee >= 0),
  total        INTEGER NOT NULL CHECK (total >= 0)
);
CREATE INDEX IF NOT EXISTS idx_sales_order_customer ON sales_order(customer_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_order_status ON sales_order(status);

-- 12. order_item (immutable snapshot)
CREATE TABLE IF NOT EXISTS order_item (
  order_no    TEXT    NOT NULL REFERENCES sales_order(order_no),
  sku         TEXT    NOT NULL REFERENCES fan_variant(sku),
  description TEXT    NOT NULL,
  qty         INTEGER NOT NULL CHECK (qty > 0),
  unit_price  INTEGER NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (order_no, sku)
);

-- 13. stock_reservation
CREATE TABLE IF NOT EXISTS stock_reservation (
  order_no TEXT    NOT NULL REFERENCES sales_order(order_no),
  sku      TEXT    NOT NULL REFERENCES fan_variant(sku),
  qty      INTEGER NOT NULL CHECK (qty > 0),
  status   TEXT    NOT NULL CHECK (status IN ('Active', 'Released', 'Consumed')),
  PRIMARY KEY (order_no, sku)
);

-- 14. order_event (each status entered at most once per order)
CREATE TABLE IF NOT EXISTS order_event (
  order_no  TEXT NOT NULL REFERENCES sales_order(order_no),
  status    TEXT NOT NULL CHECK (status IN ('Awaiting payment', 'Ready for dispatch', 'Dispatched', 'Delivered', 'Cancelled')),
  event_at  TEXT NOT NULL,
  event_ref TEXT,
  PRIMARY KEY (order_no, status)
);

-- 15. payment
CREATE TABLE IF NOT EXISTS payment (
  order_no    TEXT    PRIMARY KEY REFERENCES sales_order(order_no),
  method      TEXT    NOT NULL CHECK (method IN ('COD', 'Transfer')),
  amount_due  INTEGER NOT NULL CHECK (amount_due >= 0),
  received    INTEGER NOT NULL DEFAULT 0 CHECK (received >= 0),
  status      TEXT    NOT NULL CHECK (status IN ('Pending', 'Paid')),
  receipt_ref TEXT,
  received_at TEXT,
  UNIQUE (method, receipt_ref)
);

-- 16. return_request (case_slot=1 for active/completed, NULL for Rejected)
CREATE TABLE IF NOT EXISTS return_request (
  return_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no      TEXT    NOT NULL REFERENCES sales_order(order_no),
  reason        TEXT    NOT NULL,
  evidence_refs TEXT    NOT NULL DEFAULT '[]', -- JSON
  submitted_at  TEXT    NOT NULL,
  status        TEXT    NOT NULL CHECK (status IN ('Submitted', 'Approved', 'Rejected', 'Inspected')),
  decision_note TEXT,
  decided_at    TEXT,
  case_slot     INTEGER CHECK (case_slot IS NULL OR case_slot = 1),
  UNIQUE (order_no, case_slot)
);
CREATE INDEX IF NOT EXISTS idx_return_request_order ON return_request(order_no);

-- 17. return_inspection
CREATE TABLE IF NOT EXISTS return_inspection (
  return_id    INTEGER NOT NULL REFERENCES return_request(return_id),
  order_no     TEXT    NOT NULL REFERENCES sales_order(order_no),
  sku          TEXT    NOT NULL,
  received_qty INTEGER NOT NULL CHECK (received_qty >= 0),
  saleable_qty INTEGER NOT NULL CHECK (saleable_qty >= 0 AND saleable_qty <= received_qty),
  checked_at   TEXT    NOT NULL,
  PRIMARY KEY (return_id, sku),
  FOREIGN KEY (order_no, sku) REFERENCES order_item(order_no, sku)
);

-- 18. refund (PK is order_no matching Section 4.3.2 & sd A4)
CREATE TABLE IF NOT EXISTS refund (
  order_no    TEXT    PRIMARY KEY REFERENCES sales_order(order_no),
  return_id   INTEGER REFERENCES return_request(return_id), -- NULL for pre-dispatch paid cancellation
  amount_due  INTEGER NOT NULL CHECK (amount_due >= 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status      TEXT    NOT NULL CHECK (status IN ('Pending', 'Refunded')),
  payout_ref  TEXT    UNIQUE,
  paid_at     TEXT
);

-- 19. audit_entry
CREATE TABLE IF NOT EXISTS audit_entry (
  audit_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id   INTEGER REFERENCES account(account_id), -- NULL for automatic/external events
  event_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  action     TEXT    NOT NULL,
  source_ref TEXT    NOT NULL,
  old_value  TEXT, -- JSON
  new_value  TEXT  -- JSON
);
CREATE INDEX IF NOT EXISTS idx_audit_entry_time ON audit_entry(event_at DESC);

-- Auxiliary dev simulator table: Email Service outbox (S1 / U4)
CREATE TABLE IF NOT EXISTS dev_email_outbox (
  email_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email      TEXT    NOT NULL,
  subject       TEXT    NOT NULL,
  purpose       TEXT    NOT NULL,
  action_url    TEXT,
  body_text     TEXT    NOT NULL,
  status        TEXT    NOT NULL CHECK (status IN ('Sent', 'Failed')),
  error_message TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
