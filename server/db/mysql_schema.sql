-- ManyFans (Electric Fan Store Website)
-- Exact 19-table relational schema for MySQL 8.0+
-- Matches Section 4.3.2 of ManyFans_Design_Report_Updated.docx

CREATE DATABASE IF NOT EXISTS manyfans_store
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE manyfans_store;

-- 1. account
CREATE TABLE IF NOT EXISTS account (
  account_id      BIGINT       AUTO_INCREMENT PRIMARY KEY,
  email           VARCHAR(254) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  display_name    VARCHAR(100) NOT NULL,
  phone           VARCHAR(25)  NULL,
  default_address VARCHAR(350) NULL,
  role            VARCHAR(16)  NOT NULL,
  status          VARCHAR(12)  NOT NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_account_role   CHECK (role IN ('Customer', 'Administrator')),
  CONSTRAINT chk_account_status CHECK (status IN ('Pending', 'Active', 'Disabled'))
) ENGINE=InnoDB;

-- 2. account_token
CREATE TABLE IF NOT EXISTS account_token (
  token_hash BINARY(32)  PRIMARY KEY,
  account_id BIGINT      NOT NULL,
  purpose    VARCHAR(16) NOT NULL,
  expires_at DATETIME    NOT NULL,
  used_at    DATETIME    NULL,
  CONSTRAINT fk_token_account  FOREIGN KEY (account_id) REFERENCES account(account_id) ON DELETE CASCADE,
  CONSTRAINT chk_token_purpose CHECK (purpose IN ('VerifyEmail', 'ResetPassword'))
) ENGINE=InnoDB;

-- 3. account_session
CREATE TABLE IF NOT EXISTS account_session (
  session_key BINARY(32) PRIMARY KEY,
  account_id  BIGINT     NOT NULL,
  expires_at  DATETIME   NOT NULL,
  revoked_at  DATETIME   NULL,
  CONSTRAINT fk_session_account FOREIGN KEY (account_id) REFERENCES account(account_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. fan_model
CREATE TABLE IF NOT EXISTS fan_model (
  model_id        BIGINT       AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(120) NOT NULL,
  brand           VARCHAR(80)  NOT NULL,
  category        VARCHAR(60)  NOT NULL,
  power_w         DECIMAL(7,2) NOT NULL,
  blade_cm        DECIMAL(6,2) NULL,
  speed_count     SMALLINT     NOT NULL,
  features        JSON         NOT NULL,
  warranty_months SMALLINT     NOT NULL,
  image_refs      JSON         NOT NULL,
  active          BOOLEAN      NOT NULL DEFAULT TRUE,
  CONSTRAINT chk_model_power    CHECK (power_w > 0),
  CONSTRAINT chk_model_blade    CHECK (blade_cm IS NULL OR blade_cm > 0),
  CONSTRAINT chk_model_speeds   CHECK (speed_count >= 1),
  CONSTRAINT chk_model_warranty CHECK (warranty_months >= 0)
) ENGINE=InnoDB;

-- 5. fan_variant
CREATE TABLE IF NOT EXISTS fan_variant (
  sku      VARCHAR(40)   PRIMARY KEY,
  model_id BIGINT        NOT NULL,
  options  JSON          NOT NULL,
  price    DECIMAL(14,0) NOT NULL,
  active   BOOLEAN       NOT NULL DEFAULT TRUE,
  CONSTRAINT fk_variant_model  FOREIGN KEY (model_id) REFERENCES fan_model(model_id),
  CONSTRAINT chk_variant_price CHECK (price >= 0)
) ENGINE=InnoDB;

-- 6. stock_balance
CREATE TABLE IF NOT EXISTS stock_balance (
  sku      VARCHAR(40) PRIMARY KEY,
  on_hand  INT         NOT NULL DEFAULT 0,
  reserved INT         NOT NULL DEFAULT 0,
  CONSTRAINT fk_stock_variant   FOREIGN KEY (sku) REFERENCES fan_variant(sku),
  CONSTRAINT chk_stock_nonneg   CHECK (on_hand >= 0 AND reserved >= 0),
  CONSTRAINT chk_stock_reserved CHECK (reserved <= on_hand)
) ENGINE=InnoDB;

-- 7. stock_movement
CREATE TABLE IF NOT EXISTS stock_movement (
  movement_id BIGINT       AUTO_INCREMENT PRIMARY KEY,
  sku         VARCHAR(40)  NOT NULL,
  kind        VARCHAR(16)  NOT NULL,
  delta       INT          NOT NULL,
  event_ref   VARCHAR(80)  NOT NULL,
  reason      VARCHAR(255) NULL,
  recorded_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_move_variant FOREIGN KEY (sku) REFERENCES fan_variant(sku),
  CONSTRAINT uq_move_idemp   UNIQUE (sku, kind, event_ref),
  CONSTRAINT chk_move_kind   CHECK (kind IN ('Receipt', 'Adjustment', 'Dispatch', 'Return')),
  CONSTRAINT chk_move_delta  CHECK (delta <> 0)
) ENGINE=InnoDB;

-- 8. cart
CREATE TABLE IF NOT EXISTS cart (
  cart_id     BIGINT AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT NOT NULL UNIQUE,
  CONSTRAINT fk_cart_customer FOREIGN KEY (customer_id) REFERENCES account(account_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 9. cart_item
CREATE TABLE IF NOT EXISTS cart_item (
  cart_id BIGINT      NOT NULL,
  sku     VARCHAR(40) NOT NULL,
  qty     INT         NOT NULL,
  PRIMARY KEY (cart_id, sku),
  CONSTRAINT fk_ci_cart    FOREIGN KEY (cart_id) REFERENCES cart(cart_id) ON DELETE CASCADE,
  CONSTRAINT fk_ci_variant FOREIGN KEY (sku) REFERENCES fan_variant(sku),
  CONSTRAINT chk_ci_qty    CHECK (qty > 0)
) ENGINE=InnoDB;

-- 10. store_policy
CREATE TABLE IF NOT EXISTS store_policy (
  policy_id      BIGINT   AUTO_INCREMENT PRIMARY KEY,
  effective_at   DATETIME NOT NULL UNIQUE,
  shipping_rules JSON     NOT NULL,
  allow_cod      BOOLEAN  NOT NULL,
  allow_transfer BOOLEAN  NOT NULL,
  return_days    SMALLINT NOT NULL,
  CONSTRAINT chk_policy_pay    CHECK (allow_cod = TRUE OR allow_transfer = TRUE),
  CONSTRAINT chk_policy_return CHECK (return_days >= 0)
) ENGINE=InnoDB;

-- 11. sales_order
CREATE TABLE IF NOT EXISTS sales_order (
  order_no     VARCHAR(24)   PRIMARY KEY,
  customer_id  BIGINT        NOT NULL,
  policy_id    BIGINT        NOT NULL,
  placed_at    DATETIME      NOT NULL,
  status       VARCHAR(20)   NOT NULL,
  recipient    VARCHAR(100)  NOT NULL,
  phone        VARCHAR(25)   NOT NULL,
  address      VARCHAR(350)  NOT NULL,
  shipping_fee DECIMAL(14,0) NOT NULL,
  total        DECIMAL(14,0) NOT NULL,
  CONSTRAINT fk_order_customer FOREIGN KEY (customer_id) REFERENCES account(account_id),
  CONSTRAINT fk_order_policy   FOREIGN KEY (policy_id) REFERENCES store_policy(policy_id),
  CONSTRAINT chk_order_status  CHECK (status IN ('Awaiting payment', 'Ready for dispatch', 'Dispatched', 'Delivered', 'Cancelled')),
  CONSTRAINT chk_order_amounts CHECK (shipping_fee >= 0 AND total >= 0)
) ENGINE=InnoDB;

-- 12. order_item
CREATE TABLE IF NOT EXISTS order_item (
  order_no    VARCHAR(24)   NOT NULL,
  sku         VARCHAR(40)   NOT NULL,
  description VARCHAR(255)  NOT NULL,
  qty         INT           NOT NULL,
  unit_price  DECIMAL(14,0) NOT NULL,
  PRIMARY KEY (order_no, sku),
  CONSTRAINT fk_oi_order   FOREIGN KEY (order_no) REFERENCES sales_order(order_no),
  CONSTRAINT fk_oi_variant FOREIGN KEY (sku) REFERENCES fan_variant(sku),
  CONSTRAINT chk_oi_qty    CHECK (qty > 0),
  CONSTRAINT chk_oi_price  CHECK (unit_price >= 0)
) ENGINE=InnoDB;

-- 13. stock_reservation
CREATE TABLE IF NOT EXISTS stock_reservation (
  order_no VARCHAR(24) NOT NULL,
  sku      VARCHAR(40) NOT NULL,
  qty      INT         NOT NULL,
  status   VARCHAR(12) NOT NULL,
  PRIMARY KEY (order_no, sku),
  CONSTRAINT fk_res_order   FOREIGN KEY (order_no) REFERENCES sales_order(order_no),
  CONSTRAINT fk_res_variant FOREIGN KEY (sku) REFERENCES fan_variant(sku),
  CONSTRAINT chk_res_qty    CHECK (qty > 0),
  CONSTRAINT chk_res_status CHECK (status IN ('Active', 'Released', 'Consumed'))
) ENGINE=InnoDB;

-- 14. order_event
CREATE TABLE IF NOT EXISTS order_event (
  order_no  VARCHAR(24) NOT NULL,
  status    VARCHAR(20) NOT NULL,
  event_at  DATETIME    NOT NULL,
  event_ref VARCHAR(80) NULL,
  PRIMARY KEY (order_no, status),
  CONSTRAINT fk_oe_order  FOREIGN KEY (order_no) REFERENCES sales_order(order_no),
  CONSTRAINT chk_oe_stage CHECK (status IN ('Awaiting payment', 'Ready for dispatch', 'Dispatched', 'Delivered', 'Cancelled'))
) ENGINE=InnoDB;

-- 15. payment
CREATE TABLE IF NOT EXISTS payment (
  order_no    VARCHAR(24)   PRIMARY KEY,
  method      VARCHAR(12)   NOT NULL,
  amount_due  DECIMAL(14,0) NOT NULL,
  received    DECIMAL(14,0) NOT NULL DEFAULT 0,
  status      VARCHAR(10)   NOT NULL,
  receipt_ref VARCHAR(80)   NULL,
  received_at DATETIME      NULL,
  CONSTRAINT fk_pay_order   FOREIGN KEY (order_no) REFERENCES sales_order(order_no),
  CONSTRAINT uq_pay_receipt UNIQUE (method, receipt_ref),
  CONSTRAINT chk_pay_method CHECK (method IN ('COD', 'Transfer')),
  CONSTRAINT chk_pay_status CHECK (status IN ('Pending', 'Paid')),
  CONSTRAINT chk_pay_amt    CHECK (amount_due >= 0 AND received >= 0)
) ENGINE=InnoDB;

-- 16. return_request
CREATE TABLE IF NOT EXISTS return_request (
  return_id     BIGINT       AUTO_INCREMENT PRIMARY KEY,
  order_no      VARCHAR(24)  NOT NULL,
  reason        TEXT         NOT NULL,
  evidence_refs JSON         NOT NULL,
  submitted_at  DATETIME     NOT NULL,
  status        VARCHAR(12)  NOT NULL,
  decision_note VARCHAR(255) NULL,
  decided_at    DATETIME     NULL,
  case_slot     TINYINT      NULL,
  CONSTRAINT fk_rr_order   FOREIGN KEY (order_no) REFERENCES sales_order(order_no),
  CONSTRAINT uq_rr_slot    UNIQUE (order_no, case_slot),
  CONSTRAINT chk_rr_status CHECK (status IN ('Submitted', 'Approved', 'Rejected', 'Inspected')),
  CONSTRAINT chk_rr_slot   CHECK (case_slot IS NULL OR case_slot = 1)
) ENGINE=InnoDB;

-- 17. return_inspection
CREATE TABLE IF NOT EXISTS return_inspection (
  return_id    BIGINT      NOT NULL,
  order_no     VARCHAR(24) NOT NULL,
  sku          VARCHAR(40) NOT NULL,
  received_qty INT         NOT NULL,
  saleable_qty INT         NOT NULL,
  checked_at   DATETIME    NOT NULL,
  PRIMARY KEY (return_id, sku),
  CONSTRAINT fk_ri_return FOREIGN KEY (return_id) REFERENCES return_request(return_id),
  CONSTRAINT fk_ri_item   FOREIGN KEY (order_no, sku) REFERENCES order_item(order_no, sku),
  CONSTRAINT chk_ri_qty   CHECK (received_qty >= 0 AND saleable_qty >= 0 AND saleable_qty <= received_qty)
) ENGINE=InnoDB;

-- 18. refund
CREATE TABLE IF NOT EXISTS refund (
  order_no    VARCHAR(24)   PRIMARY KEY,
  return_id   BIGINT        NULL,
  amount_due  DECIMAL(14,0) NOT NULL,
  paid_amount DECIMAL(14,0) NOT NULL DEFAULT 0,
  status      VARCHAR(12)   NOT NULL,
  payout_ref  VARCHAR(80)   NULL UNIQUE,
  paid_at     DATETIME      NULL,
  CONSTRAINT fk_ref_order  FOREIGN KEY (order_no) REFERENCES sales_order(order_no),
  CONSTRAINT fk_ref_return FOREIGN KEY (return_id) REFERENCES return_request(return_id),
  CONSTRAINT chk_ref_stat  CHECK (status IN ('Pending', 'Refunded')),
  CONSTRAINT chk_ref_amt   CHECK (amount_due >= 0 AND paid_amount >= 0)
) ENGINE=InnoDB;

-- 19. audit_entry
CREATE TABLE IF NOT EXISTS audit_entry (
  audit_id   BIGINT       AUTO_INCREMENT PRIMARY KEY,
  actor_id   BIGINT       NULL,
  event_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  action     VARCHAR(50)  NOT NULL,
  source_ref VARCHAR(100) NOT NULL,
  old_value  JSON         NULL,
  new_value  JSON         NULL,
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES account(account_id)
) ENGINE=InnoDB;
