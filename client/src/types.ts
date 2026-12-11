export type Role = 'Customer' | 'Administrator';
export type AccountStatus = 'Pending' | 'Active' | 'Disabled';
export type OrderStatus =
  | 'Awaiting payment'
  | 'Ready for dispatch'
  | 'Dispatched'
  | 'Delivered'
  | 'Cancelled';
export type PaymentMethod = 'COD' | 'Transfer';
export type PaymentStatus = 'Pending' | 'Paid';
export type ReturnStatus = 'Submitted' | 'Approved' | 'Rejected' | 'Inspected';
export type RefundStatus = 'Pending' | 'Refunded';
export type FanCategory = 'Pedestal' | 'Desk' | 'Wall-mounted' | 'Ceiling' | 'Rechargeable';

export interface User {
  account_id: number;
  email: string;
  display_name: string;
  phone: string;
  default_address: string;
  role: Role;
  status: AccountStatus;
  created_at: string;
  active_sessions?: number;
  is_last_active_admin?: boolean;
}

export interface FanFeatures {
  tagline?: string;
  badge?: string;
  motor?: string;
  noiseMinDb?: number;
  noiseMaxDb?: number;
  airflowM3Min?: number;
  standardPowerW?: number;
  batteryHours?: number | null;
  bladeMaterial?: string;
  throwMeters?: number;
  replacementDays?: number;
  remoteControl?: boolean;
  timer?: string;
  builtInBattery?: boolean;
}

export interface FanVariant {
  sku: string;
  model_id: number;
  options: {
    finish?: string;
    colorHex?: string;
  };
  price: number;
  active: boolean;
  on_hand: number;
  reserved: number;
  available: number;
}

export interface FanModel {
  model_id: number;
  name: string;
  brand: string;
  category: FanCategory;
  power_w: number;
  blade_cm: number | null;
  speed_count: number;
  features: FanFeatures;
  warranty_months: number;
  image_refs: string[];
  active: boolean;
  min_price: number;
  max_price: number;
  total_available: number;
  variants: FanVariant[];
}

export interface CompareResponse {
  models: FanModel[];
  best: {
    min_price: number;
    noiseMinDb: number;
    airflowM3Min: number;
    standardPowerW: number;
    batteryHours: number;
    warranty_months: number;
  };
}

export interface CartItem {
  sku: string;
  model_id: number;
  model_name: string;
  category: string;
  finish: string;
  colorHex: string;
  image: string;
  qty: number;
  unit_price: number;
  line_total: number;
  available: number;
  active: boolean;
  issue: string | null;
}

export interface CartState {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  hasIssues: boolean;
}

export interface ShippingArea {
  code: string;
  label: string;
  fee: number;
}

export interface StorePolicy {
  policy_id: number;
  effective_at: string;
  shipping_rules: {
    defaultFee: number;
    areas: ShippingArea[];
  };
  allow_cod: boolean;
  allow_transfer: boolean;
  return_days: number;
}

export interface OrderItem {
  sku: string;
  description: string;
  qty: number;
  unit_price: number;
  line_total: number;
  reservation_status: string;
  image: string;
}

export interface OrderEvent {
  status: OrderStatus;
  event_at: string;
  event_ref: string | null;
}

export interface EvidenceRef {
  name: string;
  url?: string;
  note?: string;
  size?: number;
  mime?: string;
}

export interface ReturnInspection {
  sku: string;
  received_qty: number;
  saleable_qty: number;
  checked_at: string;
}

export interface ReturnRequest {
  return_id: number;
  order_no: string;
  reason: string;
  evidence_refs: EvidenceRef[];
  submitted_at: string;
  status: ReturnStatus;
  decision_note: string | null;
  decided_at: string | null;
  case_slot: number | null;
  inspections: ReturnInspection[];
}

export interface RefundRecord {
  order_no: string;
  return_id: number | null;
  amount_due: number;
  paid_amount: number;
  status: RefundStatus;
  payout_ref: string | null;
  paid_at: string | null;
}

export interface SalesOrder {
  order_no: string;
  customer_id: number;
  customer: {
    account_id: number;
    display_name: string;
    email: string;
    phone: string;
  } | null;
  policy_id: number;
  policy_snapshot: {
    return_days: number;
    effective_at: string;
  } | null;
  placed_at: string;
  status: OrderStatus;
  recipient: string;
  phone: string;
  address: string;
  subtotal: number;
  shipping_fee: number;
  total: number;
  items: OrderItem[];
  events: OrderEvent[];
  payment: {
    method: PaymentMethod;
    amount_due: number;
    received: number;
    status: PaymentStatus;
    receipt_ref: string | null;
    received_at: string | null;
  } | null;
  returns: ReturnRequest[];
  refund: RefundRecord | null;
  delivered_at: string | null;
  return_deadline: string | null;
  can_cancel: boolean;
  can_request_return: boolean;
  can_record_cod: boolean;
}

export interface AuditEntry {
  audit_id: number;
  actor_name: string;
  event_at: string;
  action: string;
  source_ref: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
}

export interface InventoryItem {
  sku: string;
  model_id: number;
  model_name: string;
  finish: string;
  category: string;
  price: number;
  active: boolean;
  on_hand: number;
  reserved: number;
  available: number;
  low_stock: boolean;
}

export interface StockMovement {
  movement_id: number;
  sku: string;
  model_name: string;
  kind: 'Receipt' | 'Adjustment' | 'Dispatch' | 'Return';
  delta: number;
  event_ref: string;
  reason: string;
  recorded_at: string;
}

export interface ReturnCase {
  case_id: string;
  case_type: 'whole_order_return' | 'paid_cancellation';
  return_id: number | null;
  order_no: string;
  submitted_at: string;
  return_status: ReturnStatus | null;
  refund_status: RefundStatus | null;
  amount_due: number;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  customer_name: string;
  return_request: ReturnRequest | null;
  refund: RefundRecord | null;
  order: SalesOrder;
}

export interface DevEmail {
  email_id: number;
  to_email: string;
  subject: string;
  purpose: string;
  action_url: string | null;
  body_text: string;
  status: 'Sent' | 'Failed';
  error_message: string | null;
  created_at: string;
}
