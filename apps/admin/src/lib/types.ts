export type StaffRole = "admin" | "ops" | "support";

export type Staff = {
  user_id: string;
  email: string;
  full_name: string;
  role: StaffRole;
  is_active: boolean;
  created_at: string;
};

export type OrderStatus = "created" | "processing" | "success" | "failed" | "refunded";

export type AdminOrder = {
  id: string;
  order_no: number;
  user_id: string;
  amount_paise: number;
  cashback_paise: number;
  commission_paise: number;
  status: OrderStatus;
  category_id: string;
  category_name: string;
  category_icon: string;
  operator_code: string | null;
  biller_id: string | null;
  biller_name: string | null;
  account_ref: string;
  circle_code: string | null;
  provider: string;
  provider_ref: string | null;
  failure_reason: string | null;
  created_at: string;
  completed_at: string | null;
  phone: string;
  full_name: string;
  coupon_code?: string | null;
  provider_status?: string | null;
  provider_message?: string | null;
  provider_order_id?: string | null;
  provider_recharge_id?: string | null;
  provider_req_id?: string | null;
  provider_submitted_at?: string | null;
  provider_checked_at?: string | null;
  provider_next_check_at?: string | null;
  payable_paise?: number;
  coupon_discount_paise?: number;
};

export type Topup = {
  id: string;
  topup_no: number;
  user_id: string;
  amount_paise: number;
  method: string;
  status: "pending" | "paid" | "failed" | "expired" | "rejected";
  gateway_ref: string | null;
  utr: string | null;
  screenshot_url: string | null;
  utr_submitted_at: string | null;
  note: string | null;
  credited_at: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  phone: string;
  full_name: string;
  email: string | null;
  referral_code: string;
  status: "active" | "blocked" | "closed";
  created_at: string;
  last_login_at: string | null;
};

export type AdminUser = Profile & {
  balance_paise: number;
  orders_count: number;
  lifetime_paise: number;
};

export type Category = {
  id: string;
  name: string;
  group_name: string;
  kind: "plan" | "biller" | "amount";
  icon: string;
  badge: string | null;
  tagline: string;
  input_label: string;
  input_hint: string;
  input_type: string;
  commission_bps: number;
  sort_order: number;
  is_active: boolean;
  is_coming_soon: boolean;
};

export type Operator = {
  code: string;
  category_id: string;
  name: string;
  short_name: string;
  color: string;
  logo_text: string;
  provider_code?: string | null;
  robotik_lapu_id?: string | null;
  zivpe_code?: string | null;
  zivpe_code_low?: string | null;
  zivpe_code_min_paise?: number | null;
  zivpe_code_low_min_paise?: number | null;
  zivpe_low_max_paise?: number | null;
  is_active: boolean;
  is_coming_soon: boolean;
  sort_order: number;
};

export type Circle = {
  code: string;
  name: string;
  is_active: boolean;
  is_coming_soon: boolean;
  sort_order: number;
};

export type Plan = {
  id: number;
  operator_code: string;
  circle_code: string | null;
  amount_paise: number;
  plan_type: string;
  validity_label: string;
  data_label: string;
  description: string;
  is_popular: boolean;
  is_active: boolean;
  is_coming_soon: boolean;
  sort_order: number;
};

export type Biller = {
  id: string;
  category_id: string;
  code: string;
  name: string;
  short_name: string;
  state: string;
  provider_code?: string | null;
  supports_fetch: boolean;
  min_amount_paise: number;
  max_amount_paise: number;
  commission_bps: number | null;
  is_active: boolean;
  is_coming_soon: boolean;
  sort_order: number;
};

export type Coupon = {
  code: string;
  title: string;
  description: string;
  discount_type: "percent" | "flat";
  percent_bps: number;
  flat_paise: number;
  max_discount_paise: number;
  min_order_paise: number;
  categories: string[];
  max_uses: number;
  used_count: number;
  per_user_limit: number;
  starts_at: string;
  expires_at: string | null;
  is_active: boolean;
};

export type SupportTicket = {
  id: string;
  ticket_no: number;
  user_id: string;
  subject: string;
  category: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "pending" | "resolved" | "closed";
  source: string;
  last_message_at: string;
  created_at: string;
  profiles?: { phone: string; full_name: string };
};

export type SupportMessage = {
  id: number;
  ticket_id: string;
  sender: "user" | "staff" | "system";
  sender_id: string | null;
  body: string;
  created_at: string;
};

export type AppSettings = {
  id: number;
  app_name: string;
  app_tagline: string;
  support_whatsapp: string;
  support_phone: string;
  support_email: string;
  upi_vpa: string;
  upi_name: string;
  upi_qr_url: string;
  upi_instructions: string;
  signup_enabled: boolean;
  provider_mode: "demo" | "live";
  provider_name: string;
  min_topup_paise: number;
  max_topup_paise: number;
  min_recharge_paise: number;
  max_recharge_paise: number;
  cashback_percent_bps: number;
  referral_bonus_paise: number;
  maintenance_mode: boolean;
  maintenance_message: string;
  announcement: string;
  updated_at: string;
};

export type AuditEntry = {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
};

export type WalletLedgerEntry = {
  id: number;
  user_id: string;
  phone: string;
  full_name: string;
  delta_paise: number;
  balance_after_paise: number;
  entry_type: string;
  reference_type: string;
  reference_id: string;
  note: string | null;
  created_at: string;
};

export type Banner = {
  id: string;
  title: string;
  subtitle: string;
  eyebrow: string;
  image_url: string | null;
  action_type: string;
  action_value: string | null;
  bg_start: string;
  bg_end: string;
  text_color: string;
  accent_color: string;
  sort_order: number;
  is_active: boolean;
  is_coming_soon: boolean;
};

export type ContentPage = {
  slug: string;
  title: string;
  body: string;
  is_active: boolean;
  updated_at: string;
};
