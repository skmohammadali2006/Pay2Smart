use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Default, Serialize, Deserialize)]
pub struct User {
    pub id: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub full_name: String,
    #[serde(default)]
    pub referral_code: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub has_tpin: bool,
    #[serde(default)]
    pub wallet_balance: i64,
    #[serde(default)]
    pub created_at: Option<String>,
}

impl User {
    pub fn first_name(&self) -> String {
        self.full_name
            .split_whitespace()
            .next()
            .unwrap_or("there")
            .to_string()
    }
}

#[derive(Clone, Debug, PartialEq, Default, Serialize, Deserialize)]
pub struct StoredSession {
    pub access_token: String,
    #[serde(default)]
    pub refresh_token: String,
    pub expires_at: i64,
    pub user: User,
    #[serde(default)]
    pub wallet_balance: i64,
}

#[derive(Clone, Debug, PartialEq, Default)]
pub struct AuthResult {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: i64,
    pub user: User,
    pub wallet_balance: i64,
    pub is_new: bool,
}

#[derive(Clone, Debug, PartialEq, Default)]
pub struct SignupResult {
    pub session: Option<AuthResult>,
    pub needs_confirmation: bool,
    pub email: String,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct ContentPage {
    #[serde(default)]
    pub slug: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub body: String,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct MediaUpload {
    #[serde(default)]
    pub upload_url: String,
    #[serde(default)]
    pub public_url: String,
    #[serde(default)]
    pub key: String,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct PublicSettings {
    #[serde(default)]
    pub app_name: String,
    #[serde(default)]
    pub app_tagline: String,
    #[serde(default)]
    pub support_whatsapp: String,
    #[serde(default)]
    pub support_phone: String,
    #[serde(default)]
    pub support_email: String,
    #[serde(default)]
    pub upi_vpa: String,
    #[serde(default)]
    pub upi_name: String,
    #[serde(default)]
    pub upi_qr_url: String,
    #[serde(default)]
    pub upi_instructions: String,
    #[serde(default = "default_true")]
    pub signup_enabled: bool,
    #[serde(default)]
    pub provider_mode: String,
    #[serde(default)]
    pub min_topup_paise: i64,
    #[serde(default)]
    pub max_topup_paise: i64,
    #[serde(default)]
    pub min_recharge_paise: i64,
    #[serde(default)]
    pub max_recharge_paise: i64,
    #[serde(default)]
    pub cashback_percent_bps: i64,
    #[serde(default)]
    pub referral_bonus_paise: i64,
    #[serde(default)]
    pub maintenance_mode: bool,
    #[serde(default)]
    pub maintenance_message: String,
    #[serde(default)]
    pub announcement: String,
}

impl Default for PublicSettings {
    fn default() -> Self {
        Self {
            app_name: "BetaPay".to_string(),
            app_tagline: String::new(),
            support_whatsapp: String::new(),
            support_phone: String::new(),
            support_email: String::new(),
            upi_vpa: String::new(),
            upi_name: String::new(),
            upi_qr_url: String::new(),
            upi_instructions: String::new(),
            // Sign-ups stay open until the backend explicitly turns them off.
            // A failed settings fetch must never lock the account screen.
            signup_enabled: true,
            provider_mode: String::new(),
            min_topup_paise: 10_000,
            max_topup_paise: 1_000_000,
            min_recharge_paise: 1_000,
            max_recharge_paise: 5_000_000,
            cashback_percent_bps: 0,
            referral_bonus_paise: 0,
            maintenance_mode: false,
            maintenance_message: String::new(),
            announcement: String::new(),
        }
    }
}

/// Copy written before the BetaPay rename can still arrive from a database
/// row, a stored notification or an edge function that has not been redeployed
/// yet. Render the current brand in every case.
pub fn brand_copy(text: &str) -> String {
    text.replace("Pay2Smart", "BetaPay")
        .replace("pay2smart", "betapay")
        .replace("PAY2SMART", "BETAPAY")
        .replace("RechargePay", "BetaPay")
        .replace("rechargepay", "betapay")
        .replace("RECHARGEPAY", "BETAPAY")
        .replace("Pay2Back", "BetaPay")
        .replace("pay2back", "betapay")
        .replace("PAY2BACK", "BETAPAY")
}

impl PublicSettings {
    pub fn display_name(&self) -> String {
        if self.app_name.trim().is_empty() {
            "BetaPay".to_string()
        } else {
            brand_copy(&self.app_name)
        }
    }

    pub fn whatsapp_link(&self) -> String {
        let number = self
            .support_whatsapp
            .replace(|c: char| !c.is_ascii_digit(), "");
        format!(
            "https://wa.me/{}?text={}",
            number,
            urlencode("Hi BetaPay support, I need help with my account.")
        )
    }
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Category {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub group_name: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub icon: String,
    #[serde(default)]
    pub badge: Option<String>,
    #[serde(default)]
    pub tagline: String,
    #[serde(default)]
    pub input_label: String,
    #[serde(default)]
    pub input_hint: String,
    #[serde(default)]
    pub input_type: String,
    #[serde(default)]
    pub commission_bps: i64,
    #[serde(default)]
    pub sort_order: i64,
    #[serde(default)]
    pub is_active: bool,
    #[serde(default)]
    pub is_coming_soon: bool,
}

impl Category {
    pub fn is_plan(&self) -> bool {
        self.kind == "plan"
    }
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Operator {
    pub code: String,
    #[serde(default)]
    pub category_id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub short_name: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub logo_text: String,
    #[serde(default)]
    pub sort_order: i64,
    #[serde(default)]
    pub is_coming_soon: bool,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Circle {
    pub code: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub sort_order: i64,
    #[serde(default)]
    pub is_coming_soon: bool,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Plan {
    pub id: i64,
    #[serde(default)]
    pub operator_code: String,
    #[serde(default)]
    pub circle_code: Option<String>,
    #[serde(default)]
    pub amount_paise: i64,
    #[serde(default)]
    pub plan_type: String,
    #[serde(default)]
    pub validity_label: String,
    #[serde(default)]
    pub data_label: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub is_popular: bool,
    #[serde(default)]
    pub is_coming_soon: bool,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Biller {
    pub id: String,
    #[serde(default)]
    pub category_id: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub short_name: String,
    #[serde(default)]
    pub state: String,
    #[serde(default)]
    pub supports_fetch: bool,
    #[serde(default)]
    pub min_amount_paise: i64,
    #[serde(default)]
    pub max_amount_paise: i64,
    #[serde(default)]
    pub commission_bps: Option<i64>,
    #[serde(default)]
    pub sort_order: i64,
    #[serde(default)]
    pub is_coming_soon: bool,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Wallet {
    #[serde(default)]
    pub balance_paise: i64,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct LedgerEntry {
    #[serde(default)]
    pub id: i64,
    #[serde(default)]
    pub delta_paise: i64,
    #[serde(default)]
    pub balance_after_paise: i64,
    #[serde(default)]
    pub entry_type: String,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub created_at: String,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Order {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub order_no: i64,
    #[serde(default)]
    pub category_id: String,
    #[serde(default)]
    pub operator_code: Option<String>,
    #[serde(default)]
    pub biller_id: Option<String>,
    #[serde(default)]
    pub account_ref: String,
    #[serde(default)]
    pub amount_paise: i64,
    #[serde(default)]
    pub cashback_paise: i64,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub provider_ref: Option<String>,
    #[serde(default)]
    pub failure_reason: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
    // Flattened by the recharge edge function.
    #[serde(default)]
    pub category_name: String,
    #[serde(default)]
    pub category_icon: String,
    #[serde(default)]
    pub biller_name: String,
    #[serde(default)]
    pub operator_name: String,
    #[serde(default)]
    pub plan_id: Option<i64>,
    #[serde(default)]
    pub wallet_balance: Option<i64>,
    #[serde(default)]
    pub meta: serde_json::Value,
}

impl Order {
    /// Amount actually debited from the wallet after a coupon discount.
    pub fn payable_paise(&self) -> i64 {
        self.meta
            .get("payable_amount_paise")
            .and_then(serde_json::Value::as_i64)
            .filter(|value| *value > 0)
            .unwrap_or(self.amount_paise)
    }

    pub fn coupon_discount_paise(&self) -> i64 {
        self.meta
            .get("coupon_discount_paise")
            .and_then(serde_json::Value::as_i64)
            .unwrap_or(0)
            .max(0)
    }
}

impl Order {
    pub fn display_name(&self) -> String {
        if !self.category_name.is_empty() {
            return self.category_name.clone();
        }
        self.category_id.replace('_', " ")
    }
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Bill {
    #[serde(default)]
    pub customer_name: String,
    #[serde(default)]
    pub bill_no: String,
    #[serde(default)]
    pub amount_paise: i64,
    #[serde(default)]
    pub due_date: String,
    #[serde(default)]
    pub bill_period: String,
    #[serde(default)]
    pub extra: serde_json::Value,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Topup {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub topup_no: i64,
    #[serde(default)]
    pub amount_paise: i64,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub method: String,
    #[serde(default)]
    pub utr: Option<String>,
    #[serde(default)]
    pub screenshot_url: Option<String>,
    #[serde(default)]
    pub utr_submitted_at: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub credited_at: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct TopupCreate {
    #[serde(default)]
    pub topup: Topup,
    #[serde(default)]
    pub upi_link: String,
    #[serde(default)]
    pub upi_vpa: String,
    #[serde(default)]
    pub upi_name: String,
    #[serde(default)]
    pub upi_qr_url: String,
    #[serde(default)]
    pub demo_mode: bool,
    #[serde(default)]
    pub instructions: String,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Ticket {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub ticket_no: i64,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub last_message_at: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Message {
    #[serde(default)]
    pub id: i64,
    #[serde(default)]
    pub sender: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub created_at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Banner {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub action_type: String,
    #[serde(default)]
    pub action_value: Option<String>,
    #[serde(default)]
    pub bg_start: String,
    #[serde(default)]
    pub bg_end: String,
    #[serde(default)]
    pub text_color: String,
    #[serde(default)]
    pub accent_color: String,
    #[serde(default)]
    pub is_coming_soon: bool,
}

fn safe_hex_color(value: &str, fallback: &str) -> String {
    let digits = value.trim().strip_prefix('#').unwrap_or("");
    if (digits.len() == 3 || digits.len() == 6) && digits.chars().all(|c| c.is_ascii_hexdigit()) {
        format!("#{}", digits.to_ascii_uppercase())
    } else {
        fallback.to_string()
    }
}

fn hex_luminance(hex: &str) -> f64 {
    let full = match hex.len() {
        4 => hex[1..].chars().flat_map(|c| [c, c]).collect::<String>(),
        _ => hex.trim_start_matches('#').to_string(),
    };
    if full.len() != 6 {
        return 0.0;
    }
    let channel = |part: &str| -> f64 {
        let value = u8::from_str_radix(part, 16).unwrap_or(0) as f64 / 255.0;
        if value <= 0.03928 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * channel(&full[0..2]) + 0.7152 * channel(&full[2..4]) + 0.0722 * channel(&full[4..6])
}

impl Banner {
    /// Safe CSS variables for the colourful offer card. Every colour is
    /// validated as a hex value before it reaches the inline style.
    pub fn style_vars(&self) -> String {
        let start = safe_hex_color(&self.bg_start, "#FF7A18");
        let end = safe_hex_color(&self.bg_end, "#D92D6B");
        let text = safe_hex_color(&self.text_color, "#FFFFFF");
        let accent = safe_hex_color(&self.accent_color, "#FFE28A");
        let on_accent = if hex_luminance(&accent) > 0.5 {
            "#111111"
        } else {
            "#FFFFFF"
        };
        format!(
            "--offer-start:{start};--offer-end:{end};--offer-text:{text};--offer-accent:{accent};--offer-on-accent:{on_accent};"
        )
    }
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Notification {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub action_type: String,
    #[serde(default)]
    pub action_value: Option<String>,
    #[serde(default)]
    pub read_at: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Default, Deserialize)]
pub struct Coupon {
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub discount_type: String,
    #[serde(default)]
    pub percent_bps: i64,
    #[serde(default)]
    pub flat_paise: i64,
    #[serde(default)]
    pub max_discount_paise: i64,
    #[serde(default)]
    pub min_order_paise: i64,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub expires_at: Option<String>,
}

impl Coupon {
    pub fn discount_for(&self, amount_paise: i64, category: &str) -> i64 {
        if amount_paise < self.min_order_paise {
            return 0;
        }
        if !self.categories.is_empty() && !self.categories.iter().any(|c| c == category) {
            return 0;
        }
        let raw = if self.discount_type == "flat" {
            self.flat_paise
        } else {
            (amount_paise * self.percent_bps) / 10_000
        };
        if self.max_discount_paise > 0 {
            raw.min(self.max_discount_paise)
        } else {
            raw
        }
    }
}

fn default_true() -> bool {
    true
}

pub fn urlencode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod brand_tests {
    use super::brand_copy;

    #[test]
    fn normalises_legacy_brand_copy() {
        assert_eq!(
            brand_copy("Pay2Smart respects your privacy."),
            "BetaPay respects your privacy."
        );
        assert_eq!(brand_copy("care@pay2smart.example"), "care@betapay.example");
        assert_eq!(
            brand_copy("RechargePay respects your privacy."),
            "BetaPay respects your privacy."
        );
        assert_eq!(
            brand_copy("care@rechargepay.example"),
            "care@betapay.example"
        );
        assert_eq!(
            brand_copy("Pay2Back respects your privacy."),
            "BetaPay respects your privacy."
        );
        assert_eq!(brand_copy("pay2back.in"), "betapay.in");
        assert_eq!(brand_copy("pay2smart.shop"), "betapay.shop");
        assert_eq!(brand_copy("PAY2SMART"), "BETAPAY");
        assert_eq!(brand_copy(""), "");
    }
}
