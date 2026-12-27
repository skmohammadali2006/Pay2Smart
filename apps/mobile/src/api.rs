use std::sync::{Arc, RwLock};

use reqwest::{Client, Response};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::models::*;

#[cfg(not(target_arch = "wasm32"))]
const DEFAULT_TIMEOUT_SECS: u64 = 30;

#[derive(Clone, Debug, PartialEq)]
pub struct ApiError {
    pub message: String,
    pub code: String,
    pub status: u16,
}

impl ApiError {
    pub fn new(message: impl Into<String>, code: impl Into<String>, status: u16) -> Self {
        Self {
            message: message.into(),
            code: code.into(),
            status,
        }
    }

    pub fn offline() -> Self {
        Self::new(
            "Could not reach BetaPay. Check your internet connection and try again.",
            "NETWORK",
            0,
        )
    }

    pub fn config() -> Self {
        Self::new(
            "BetaPay is not configured yet. Set PAY2SMART_SUPABASE_URL and PAY2SMART_SUPABASE_ANON_KEY.",
            "NOT_CONFIGURED",
            0,
        )
    }
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

/// Normalizes an Indian mobile number to `+91XXXXXXXXXX`.
/// Accepts plain 10-digit input, a leading 0, or a 91 / +91 prefix.
pub fn normalize_phone(input: &str) -> Option<String> {
    let digits: String = input.chars().filter(|c| c.is_ascii_digit()).collect();
    let ten = match digits.len() {
        10 => digits.as_str(),
        11 if digits.starts_with('0') => &digits[1..],
        12 if digits.starts_with("91") => &digits[2..],
        _ => return None,
    };
    if ten.len() == 10 && matches!(ten.as_bytes().first(), Some(b'6'..=b'9')) {
        Some(format!("+91{ten}"))
    } else {
        None
    }
}

fn invalid_phone() -> ApiError {
    ApiError::new(
        "Enter a valid 10-digit Indian mobile number.",
        "INVALID_PHONE",
        400,
    )
}

#[derive(Clone)]
pub struct Api {
    http: Client,
    base_url: String,
    functions_url: String,
    anon_key: String,
    token: Arc<RwLock<Option<String>>>,
}

#[derive(serde::Deserialize)]
struct FunctionError {
    #[serde(default)]
    error: Value,
    #[serde(default)]
    code: String,
}

#[derive(serde::Deserialize)]
struct PostgrestError {
    #[serde(default)]
    message: String,
    #[serde(default)]
    code: String,
}

#[derive(serde::Deserialize)]
struct OrderEnvelope {
    #[serde(default)]
    order: Option<Order>,
}

#[derive(serde::Deserialize)]
struct BillEnvelope {
    #[serde(default)]
    bill: Option<Bill>,
}

#[derive(serde::Deserialize)]
struct BalanceEnvelope {
    #[serde(default)]
    wallet_balance: Option<i64>,
}

#[derive(serde::Deserialize)]
struct TicketsEnvelope {
    #[serde(default)]
    tickets: Vec<Ticket>,
}

#[derive(serde::Deserialize)]
struct GoTrueSession {
    #[serde(default)]
    access_token: String,
    #[serde(default)]
    refresh_token: String,
    #[serde(default)]
    expires_in: i64,
}

impl Api {
    pub fn from_env() -> Result<Self, ApiError> {
        let base = option_env!("PAY2SMART_SUPABASE_URL")
            .unwrap_or("")
            .trim()
            .trim_end_matches('/')
            .to_string();
        let anon = option_env!("PAY2SMART_SUPABASE_ANON_KEY")
            .unwrap_or("")
            .trim()
            .to_string();
        if base.is_empty() || anon.is_empty() || base.contains("YOUR-PROJECT") {
            return Err(ApiError::config());
        }
        let functions = option_env!("PAY2SMART_FUNCTIONS_URL")
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("{base}/functions/v1"));
        #[cfg(not(target_arch = "wasm32"))]
        let builder =
            Client::builder().timeout(std::time::Duration::from_secs(DEFAULT_TIMEOUT_SECS));
        #[cfg(target_arch = "wasm32")]
        let builder = Client::builder();
        let http = builder.build().map_err(|_| ApiError::offline())?;
        Ok(Self {
            http,
            base_url: base,
            functions_url: functions,
            anon_key: anon,
            token: Arc::new(RwLock::new(None)),
        })
    }

    pub fn set_token(&self, token: Option<String>) {
        if let Ok(mut guard) = self.token.write() {
            *guard = token;
        }
    }

    fn bearer(&self) -> String {
        self.token
            .read()
            .ok()
            .and_then(|guard| guard.clone())
            .unwrap_or_else(|| self.anon_key.clone())
    }

    fn rest_url(&self, path: &str, query: &str) -> String {
        if query.is_empty() {
            format!("{}/rest/v1/{}", self.base_url, path)
        } else {
            format!("{}/rest/v1/{}?{}", self.base_url, path, query)
        }
    }

    async fn read_error(&self, response: Response) -> ApiError {
        let status = response.status().as_u16();
        let text = response.text().await.unwrap_or_default();
        if let Ok(parsed) = serde_json::from_str::<FunctionError>(&text) {
            let message = match &parsed.error {
                Value::String(s) if !s.is_empty() => s.clone(),
                Value::Object(obj) => obj
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("Request failed.")
                    .to_string(),
                _ => String::new(),
            };
            if !message.is_empty() {
                return ApiError::new(message, parsed.code, status);
            }
        }
        if let Ok(parsed) = serde_json::from_str::<PostgrestError>(&text) {
            if !parsed.message.is_empty() {
                let code = if parsed.code.is_empty() {
                    "API".to_string()
                } else {
                    parsed.code
                };
                return ApiError::new(parsed.message, code, status);
            }
        }
        let fallback = if text.trim().is_empty() {
            format!("Request failed (HTTP {status}).")
        } else if text.len() > 180 {
            format!("{}…", &text[..180])
        } else {
            text
        };
        ApiError::new(fallback, "API", status)
    }

    async fn get<T: DeserializeOwned>(&self, path: &str, query: &str) -> Result<T, ApiError> {
        let response = self
            .http
            .get(self.rest_url(path, query))
            .header("apikey", &self.anon_key)
            .bearer_auth(self.bearer())
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|_| ApiError::offline())?;
        if !response.status().is_success() {
            return Err(self.read_error(response).await);
        }
        response
            .json::<T>()
            .await
            .map_err(|_| ApiError::new("BetaPay returned an unexpected response.", "PARSE", 0))
    }

    async fn patch(&self, path: &str, query: &str, body: Value) -> Result<(), ApiError> {
        let response = self
            .http
            .patch(self.rest_url(path, query))
            .header("apikey", &self.anon_key)
            .bearer_auth(self.bearer())
            .header("Prefer", "return=minimal")
            .json(&body)
            .send()
            .await
            .map_err(|_| ApiError::offline())?;
        if !response.status().is_success() {
            return Err(self.read_error(response).await);
        }
        Ok(())
    }

    async fn rpc<T: DeserializeOwned>(&self, name: &str, body: Value) -> Result<T, ApiError> {
        let response = self
            .http
            .post(self.rest_url(&format!("rpc/{name}"), ""))
            .header("apikey", &self.anon_key)
            .bearer_auth(self.bearer())
            .json(&body)
            .send()
            .await
            .map_err(|_| ApiError::offline())?;
        if !response.status().is_success() {
            return Err(self.read_error(response).await);
        }
        let text = response.text().await.unwrap_or_default();
        if text.trim().is_empty() {
            return serde_json::from_str::<T>("null").map_err(|_| {
                ApiError::new("BetaPay returned an unexpected response.", "PARSE", 0)
            });
        }
        serde_json::from_str::<T>(&text)
            .map_err(|_| ApiError::new("BetaPay returned an unexpected response.", "PARSE", 0))
    }

    async fn function(&self, name: &str, body: Value) -> Result<Value, ApiError> {
        let response = self
            .http
            .post(format!("{}/{}", self.functions_url, name))
            .header("apikey", &self.anon_key)
            .bearer_auth(self.bearer())
            .json(&body)
            .send()
            .await
            .map_err(|_| ApiError::offline())?;
        if !response.status().is_success() {
            return Err(self.read_error(response).await);
        }
        response
            .json::<Value>()
            .await
            .map_err(|_| ApiError::new("BetaPay returned an unexpected response.", "PARSE", 0))
    }

    /* --------------------------------------------------------------------- */
    /* Auth (Supabase Auth: email + password)                                */
    /* --------------------------------------------------------------------- */

    async fn auth_post(&self, path: &str, body: Value) -> Result<Value, ApiError> {
        let response = self
            .http
            .post(format!("{}/auth/v1/{}", self.base_url, path))
            .header("apikey", &self.anon_key)
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await
            .map_err(|_| ApiError::offline())?;

        let status = response.status().as_u16();
        let success = response.status().is_success();
        let text = response.text().await.unwrap_or_default();
        if !success {
            return Err(auth_error_from_body(status, &text));
        }

        if text.trim().is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_str::<Value>(&text)
            .map_err(|_| ApiError::new("BetaPay returned an unexpected response.", "PARSE", 0))
    }

    async fn load_profile(&self) -> Result<User, ApiError> {
        let value: Value = self.rpc("get_my_profile", json!({})).await?;
        if value.is_null() {
            return Err(ApiError::new(
                "Your customer profile is missing. Please contact support.",
                "PROFILE_MISSING",
                409,
            ));
        }
        serde_json::from_value::<User>(value)
            .map_err(|_| ApiError::new("Could not read your profile.", "PARSE", 0))
    }

    fn session_from(&self, token: GoTrueSession, user: User, is_new: bool) -> AuthResult {
        let wallet_balance = user.wallet_balance;
        AuthResult {
            access_token: token.access_token,
            refresh_token: token.refresh_token,
            expires_at: now_ms() / 1000 + token.expires_in.max(60),
            user,
            wallet_balance,
            is_new,
        }
    }

    pub async fn sign_in(
        &self,
        email: &str,
        password: &str,
        phone: &str,
    ) -> Result<AuthResult, ApiError> {
        let phone = normalize_phone(phone).ok_or_else(invalid_phone)?;
        let value = self
            .auth_post(
                "token?grant_type=password",
                json!({ "email": email.trim(), "password": password }),
            )
            .await?;
        let token: GoTrueSession = serde_json::from_value(value).map_err(|_| {
            ApiError::new(
                "Sign-in failed. Check your email and password.",
                "AUTH",
                400,
            )
        })?;
        if token.access_token.is_empty() {
            return Err(ApiError::new(
                "Sign-in failed. Check your email and password.",
                "AUTH",
                400,
            ));
        }
        self.set_token(Some(token.access_token.clone()));
        let mut user = self.load_profile().await?;
        if user.phone != phone {
            self.set_my_phone(&user.id, &phone).await?;
            user.phone = phone;
        }
        Ok(self.session_from(token, user, false))
    }

    async fn set_my_phone(&self, user_id: &str, phone: &str) -> Result<(), ApiError> {
        self.patch(
            "profiles",
            &format!("id=eq.{}", urlencode(user_id)),
            json!({ "phone": phone }),
        )
        .await
    }

    pub async fn sign_up(
        &self,
        email: &str,
        password: &str,
        phone: &str,
        full_name: &str,
        referral: &str,
    ) -> Result<SignupResult, ApiError> {
        let phone = normalize_phone(phone).ok_or_else(invalid_phone)?;
        let value = self
            .auth_post(
                "signup",
                json!({
                    "email": email.trim(),
                    "password": password,
                    "data": {
                        "full_name": full_name.trim(),
                        "phone": phone,
                        "referral_code": referral.trim().to_uppercase(),
                    }
                }),
            )
            .await?;
        let token: GoTrueSession = serde_json::from_value(value)
            .map_err(|_| ApiError::new("Could not create your account.", "SIGNUP", 400))?;

        if token.access_token.is_empty() {
            return Ok(SignupResult {
                session: None,
                needs_confirmation: true,
                email: email.trim().to_string(),
            });
        }

        self.set_token(Some(token.access_token.clone()));
        let user = self.load_profile().await?;
        Ok(SignupResult {
            session: Some(self.session_from(token, user, true)),
            needs_confirmation: false,
            email: email.trim().to_string(),
        })
    }

    pub async fn refresh(&self, refresh_token: &str) -> Result<AuthResult, ApiError> {
        let value = self
            .auth_post(
                "token?grant_type=refresh_token",
                json!({ "refresh_token": refresh_token }),
            )
            .await?;
        let token: GoTrueSession = serde_json::from_value(value).map_err(|_| {
            ApiError::new(
                "Your session expired. Sign in again.",
                "SESSION_EXPIRED",
                401,
            )
        })?;
        if token.access_token.is_empty() {
            return Err(ApiError::new(
                "Your session expired. Sign in again.",
                "SESSION_EXPIRED",
                401,
            ));
        }
        self.set_token(Some(token.access_token.clone()));
        let user = self.load_profile().await?;
        Ok(self.session_from(token, user, false))
    }

    pub async fn request_password_reset(&self, email: &str) -> Result<(), ApiError> {
        let _ = self
            .auth_post("recover", json!({ "email": email.trim() }))
            .await?;
        Ok(())
    }

    pub async fn my_profile(&self) -> Result<User, ApiError> {
        self.load_profile().await
    }

    /* --------------------------------------------------------------------- */
    /* Catalogue & settings                                                  */
    /* --------------------------------------------------------------------- */

    pub async fn public_settings(&self) -> Result<PublicSettings, ApiError> {
        let rows: Vec<PublicSettings> = self.get("public_settings", "select=*&limit=1").await?;
        rows.into_iter().next().ok_or_else(|| {
            ApiError::new(
                "App settings are missing. Run the seed migration.",
                "NOT_CONFIGURED",
                0,
            )
        })
    }

    pub async fn content_page(&self, slug: &str) -> Result<Option<ContentPage>, ApiError> {
        let rows: Vec<ContentPage> = self
            .get(
                "content_pages",
                &format!(
                    "select=slug,title,body&slug=eq.{}&is_active=eq.true&limit=1",
                    urlencode(slug)
                ),
            )
            .await?;
        Ok(rows.into_iter().next())
    }

    pub async fn categories(&self) -> Result<Vec<Category>, ApiError> {
        let rows: Result<Vec<Category>, ApiError> = self
            .get(
                "categories",
                "select=id,name,group_name,kind,icon,badge,tagline,input_label,input_hint,input_type,commission_bps,sort_order,is_active,is_coming_soon&is_active=eq.true&order=sort_order",
            )
            .await;
        match rows {
            Ok(rows) => Ok(rows),
            // Older databases continue to serve the catalogue until the
            // Coming soon migration has been applied.
            Err(_) => {
                self.get(
                    "categories",
                    "select=id,name,group_name,kind,icon,badge,tagline,input_label,input_hint,input_type,commission_bps,sort_order,is_active&is_active=eq.true&order=sort_order",
                )
                .await
            }
        }
    }

    pub async fn operators(&self, category: &str) -> Result<Vec<Operator>, ApiError> {
        let rows: Result<Vec<Operator>, ApiError> = self
            .get(
                "operators",
                &format!(
                    "select=code,category_id,name,short_name,color,logo_text,sort_order,is_coming_soon&category_id=eq.{}&is_active=eq.true&order=sort_order",
                    urlencode(category)
                ),
            )
            .await;
        match rows {
            Ok(rows) => Ok(rows),
            Err(_) => self
                .get(
                    "operators",
                    &format!(
                        "select=code,category_id,name,short_name,color,logo_text,sort_order&category_id=eq.{}&is_active=eq.true&order=sort_order",
                        urlencode(category)
                    ),
                )
                .await,
        }
    }

    pub async fn circles(&self) -> Result<Vec<Circle>, ApiError> {
        let rows: Result<Vec<Circle>, ApiError> = self
            .get(
                "circles",
                "select=code,name,sort_order,is_coming_soon&is_active=eq.true&order=sort_order",
            )
            .await;
        match rows {
            Ok(rows) => Ok(rows),
            Err(_) => {
                self.get(
                    "circles",
                    "select=code,name,sort_order&is_active=eq.true&order=sort_order",
                )
                .await
            }
        }
    }

    pub async fn plans(&self, operator: &str, circle: Option<&str>) -> Result<Vec<Plan>, ApiError> {
        let circle_filter = match circle {
            Some(code) if !code.is_empty() => format!(
                "&or=(circle_code.is.null,circle_code.eq.{})",
                urlencode(code)
            ),
            _ => String::new(),
        };
        let rows: Result<Vec<Plan>, ApiError> = self
            .get(
                "plans",
                &format!(
                    "select=id,operator_code,circle_code,amount_paise,plan_type,validity_label,data_label,description,is_popular,is_coming_soon&operator_code=eq.{}&is_active=eq.true{}&order=amount_paise",
                    urlencode(operator),
                    circle_filter
                ),
            )
            .await;
        match rows {
            Ok(rows) => Ok(rows),
            Err(_) => {
                self.get(
                    "plans",
                    &format!(
                        "select=id,operator_code,circle_code,amount_paise,plan_type,validity_label,data_label,description,is_popular&operator_code=eq.{}&is_active=eq.true{}&order=amount_paise",
                        urlencode(operator),
                        circle_filter
                    ),
                )
                .await
            }
        }
    }

    pub async fn billers(&self, category: &str) -> Result<Vec<Biller>, ApiError> {
        let rows: Result<Vec<Biller>, ApiError> = self
            .get(
                "billers",
                &format!(
                    "select=id,category_id,code,name,short_name,state,supports_fetch,min_amount_paise,max_amount_paise,commission_bps,sort_order,is_coming_soon&category_id=eq.{}&is_active=eq.true&order=sort_order",
                    urlencode(category)
                ),
            )
            .await;
        match rows {
            Ok(rows) => Ok(rows),
            Err(_) => self
                .get(
                    "billers",
                    &format!(
                        "select=id,category_id,code,name,short_name,state,supports_fetch,min_amount_paise,max_amount_paise,commission_bps,sort_order&category_id=eq.{}&is_active=eq.true&order=sort_order",
                        urlencode(category)
                    ),
                )
                .await,
        }
    }

    pub async fn coupon(&self, code: &str) -> Result<Option<Coupon>, ApiError> {
        let rows: Vec<Coupon> = self
            .get(
                "coupons",
                &format!(
                    "select=code,title,description,discount_type,percent_bps,flat_paise,max_discount_paise,min_order_paise,categories,expires_at&code=eq.{}&is_active=eq.true&limit=1",
                    urlencode(&code.to_uppercase())
                ),
            )
            .await?;
        Ok(rows.into_iter().next())
    }

    pub async fn banners(&self) -> Result<Vec<Banner>, ApiError> {
        let rows: Result<Vec<Banner>, ApiError> = self
            .get(
                "banners",
                "select=id,title,subtitle,eyebrow,image_url,action_type,action_value,bg_start,bg_end,text_color,accent_color,is_coming_soon&is_active=eq.true&order=sort_order",
            )
            .await;
        match rows {
            Ok(rows) => Ok(rows),
            // Live databases not yet migrated keep working with the classic
            // monochrome banners; the new colour fields load after apply_all.sql.
            Err(_) => {
                self.get(
                    "banners",
                    "select=id,title,subtitle,image_url,action_type,action_value&is_active=eq.true&order=sort_order",
                )
                .await
            }
        }
    }

    /* --------------------------------------------------------------------- */
    /* Wallet, orders, profile                                               */
    /* --------------------------------------------------------------------- */

    pub async fn wallet(&self) -> Result<Wallet, ApiError> {
        let rows: Vec<Wallet> = self.get("wallets", "select=balance_paise&limit=1").await?;
        Ok(rows.into_iter().next().unwrap_or_default())
    }

    pub async fn ledger(&self, limit: u32) -> Result<Vec<LedgerEntry>, ApiError> {
        self.get(
            "wallet_ledger",
            &format!(
                "select=id,delta_paise,balance_after_paise,entry_type,note,created_at&order=created_at.desc&limit={limit}"
            ),
        )
        .await
    }

    pub async fn topups(&self, limit: u32) -> Result<Vec<Topup>, ApiError> {
        self.get(
            "topups",
            &format!(
                "select=id,topup_no,amount_paise,status,method,utr,screenshot_url,utr_submitted_at,note,credited_at,created_at&order=created_at.desc&limit={limit}"
            ),
        )
        .await
    }

    pub async fn orders(&self, limit: u32) -> Result<Vec<Order>, ApiError> {
        self.get(
            "orders",
            &format!(
                "select=id,order_no,category_id,operator_code,biller_id,account_ref,amount_paise,cashback_paise,status,provider_ref,failure_reason,created_at,meta&status=neq.failed&order=created_at.desc&limit={limit}"
            ),
        )
        .await
    }

    pub async fn order(&self, id: &str) -> Result<Order, ApiError> {
        // Orders are protected by customer-owned RLS, so fetch details directly
        // instead of depending on an edge-function receipt join. This keeps
        // history/detail available even if the edge function is being updated.
        let rows: Vec<Order> = self
            .get(
                "orders",
                &format!(
                    "select=id,order_no,category_id,operator_code,biller_id,account_ref,amount_paise,cashback_paise,status,provider_ref,failure_reason,created_at,meta&id=eq.{id}&limit=1"
                ),
            )
            .await?;
        rows.into_iter()
            .next()
            .ok_or_else(|| ApiError::new("Order not found.", "ORDER_NOT_FOUND", 404))
    }

    /// Asks the recharge edge function to refresh a pending order. For live
    /// Robotik orders this triggers a throttled (90s) provider status check;
    /// for other orders it returns the latest database row.
    pub async fn refresh_order(&self, id: &str) -> Result<Order, ApiError> {
        let value = self
            .function("recharge", json!({ "action": "status", "order_id": id }))
            .await?;
        let envelope: OrderEnvelope = serde_json::from_value(value)
            .map_err(|_| ApiError::new("BetaPay returned an unexpected order.", "PARSE", 0))?;
        envelope
            .order
            .ok_or_else(|| ApiError::new("Order not found.", "ORDER_NOT_FOUND", 404))
    }

    pub async fn support_tickets(&self) -> Result<Vec<Ticket>, ApiError> {
        let value = self
            .function("support", json!({ "action": "list" }))
            .await?;
        let envelope: TicketsEnvelope = serde_json::from_value(value)
            .map_err(|_| ApiError::new("Could not read your support tickets.", "PARSE", 0))?;
        Ok(envelope.tickets)
    }

    pub async fn support_create(&self, subject: &str, message: &str) -> Result<Ticket, ApiError> {
        let value = self
            .function(
                "support",
                json!({
                    "action": "create",
                    "subject": subject.trim(),
                    "category": "general",
                    "message": message.trim(),
                }),
            )
            .await?;
        value
            .get("ticket")
            .cloned()
            .ok_or_else(|| ApiError::new("Could not create the support ticket.", "PARSE", 0))
            .and_then(|ticket| {
                serde_json::from_value(ticket)
                    .map_err(|_| ApiError::new("Could not read the new ticket.", "PARSE", 0))
            })
    }

    pub async fn support_messages(&self, ticket_id: &str) -> Result<Vec<Message>, ApiError> {
        self.get(
            "support_messages",
            &format!(
                "select=id,sender,body,created_at&ticket_id=eq.{}&order=created_at.asc&limit=200",
                urlencode(ticket_id)
            ),
        )
        .await
    }

    pub async fn support_reply(&self, ticket_id: &str, message: &str) -> Result<(), ApiError> {
        let _: Value = self
            .function(
                "support",
                json!({
                    "action": "reply",
                    "ticket_id": ticket_id,
                    "message": message.trim(),
                }),
            )
            .await?;
        Ok(())
    }

    pub async fn support_close(&self, ticket_id: &str) -> Result<(), ApiError> {
        let _: Value = self
            .function(
                "support",
                json!({ "action": "close", "ticket_id": ticket_id }),
            )
            .await?;
        Ok(())
    }

    pub async fn update_profile_for(
        &self,
        user_id: &str,
        full_name: &str,
        phone: &str,
    ) -> Result<(), ApiError> {
        let phone = normalize_phone(phone).ok_or_else(invalid_phone)?;
        self.patch(
            "profiles",
            &format!("id=eq.{}", urlencode(user_id)),
            json!({
                "full_name": full_name.trim(),
                "phone": phone,
            }),
        )
        .await
    }

    pub async fn media_sign(
        &self,
        file_name: &str,
        content_type: &str,
        folder: &str,
    ) -> Result<MediaUpload, ApiError> {
        let value = self
            .function(
                "media",
                json!({
                    "action": "sign",
                    "file_name": file_name,
                    "content_type": content_type,
                    "folder": folder,
                }),
            )
            .await?;
        serde_json::from_value(value)
            .map_err(|_| ApiError::new("Could not prepare the image upload.", "PARSE", 0))
    }

    pub async fn set_tpin(&self, pin: &str, old_pin: Option<&str>) -> Result<(), ApiError> {
        let _: Value = self
            .rpc("set_tpin", json!({ "p_pin": pin, "p_old_pin": old_pin }))
            .await?;
        Ok(())
    }

    pub async fn notifications(&self, limit: u32) -> Result<Vec<Notification>, ApiError> {
        self.get(
            "notifications",
            &format!(
                "select=id,title,body,action_type,action_value,read_at,created_at&order=created_at.desc&limit={limit}"
            ),
        )
        .await
    }

    pub async fn mark_notifications_read(&self) -> Result<(), ApiError> {
        self.patch(
            "notifications",
            "read_at=is.null",
            json!({ "read_at": now_iso() }),
        )
        .await
    }

    /* --------------------------------------------------------------------- */
    /* Payments                                                              */
    /* --------------------------------------------------------------------- */

    pub async fn fetch_bill(
        &self,
        category: &str,
        biller_id: &str,
        account_ref: &str,
    ) -> Result<Bill, ApiError> {
        let value = self
            .function(
                "recharge",
                json!({
                    "action": "fetch-bill",
                    "category_id": category,
                    "biller_id": biller_id,
                    "account_ref": account_ref,
                }),
            )
            .await?;
        let envelope: BillEnvelope = serde_json::from_value(value)
            .map_err(|_| ApiError::new("Could not read the bill from the provider.", "PARSE", 0))?;
        envelope
            .bill
            .ok_or_else(|| ApiError::new("No bill was returned.", "BILL_FETCH_FAILED", 422))
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn create_recharge(
        &self,
        category: &str,
        operator: Option<&str>,
        biller_id: Option<&str>,
        account_ref: &str,
        circle: Option<&str>,
        plan_id: Option<i64>,
        amount_paise: i64,
        coupon: &str,
        tpin: &str,
        idempotency_key: &str,
    ) -> Result<Order, ApiError> {
        let value = self
            .function(
                "recharge",
                json!({
                    "action": "create",
                    "category_id": category,
                    "operator_code": operator,
                    "biller_id": biller_id,
                    "account_ref": account_ref,
                    "circle_code": circle,
                    "plan_id": plan_id,
                    "amount_paise": amount_paise,
                    "coupon": if coupon.trim().is_empty() { Value::Null } else { Value::String(coupon.trim().to_uppercase()) },
                    "tpin": tpin,
                    "idempotency_key": idempotency_key,
                }),
            )
            .await?;
        let envelope: OrderEnvelope = serde_json::from_value(value)
            .map_err(|_| ApiError::new("BetaPay returned an unexpected order.", "PARSE", 0))?;
        envelope
            .order
            .ok_or_else(|| ApiError::new("Order could not be created.", "ORDER_FAILED", 400))
    }

    pub async fn topup_create(&self, amount_paise: i64) -> Result<TopupCreate, ApiError> {
        let value = self
            .function(
                "topup",
                json!({ "action": "create", "amount_paise": amount_paise, "method": "upi_intent" }),
            )
            .await?;
        serde_json::from_value(value)
            .map_err(|_| ApiError::new("BetaPay returned an unexpected top-up.", "PARSE", 0))
    }

    pub async fn topup_proof(
        &self,
        topup_id: &str,
        utr: &str,
        screenshot_url: Option<&str>,
    ) -> Result<(), ApiError> {
        let _: Value = self
            .function(
                "topup",
                json!({
                    "action": "proof",
                    "topup_id": topup_id,
                    "utr": utr,
                    "screenshot_url": screenshot_url,
                }),
            )
            .await?;
        Ok(())
    }

    pub async fn topup_demo_confirm(&self, topup_id: &str) -> Result<i64, ApiError> {
        let value = self
            .function(
                "topup",
                json!({ "action": "demo-confirm", "topup_id": topup_id }),
            )
            .await?;
        let envelope: BalanceEnvelope = serde_json::from_value(value)
            .map_err(|_| ApiError::new("BetaPay returned an unexpected response.", "PARSE", 0))?;
        Ok(envelope.wallet_balance.unwrap_or(0))
    }
}

/* ------------------------------------------------------------------------- */
/* Time helpers                                                              */
/* ------------------------------------------------------------------------- */

#[cfg(target_arch = "wasm32")]
pub fn now_ms() -> i64 {
    js_sys::Date::now() as i64
}

#[cfg(not(target_arch = "wasm32"))]
pub fn now_ms() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn now_iso() -> String {
    let secs = now_ms().div_euclid(1000);
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    let rem = secs.rem_euclid(86_400);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}

/// Howard Hinnant's civil-from-days algorithm. Days are counted from
/// 1970-01-01. Returns (year, month, day).
pub fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097; // [0, 146096]
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365; // [0, 399]
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // [0, 11]
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32; // [1, 31]
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32; // [1, 12]
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn auth_error_from_body(status: u16, body: &str) -> ApiError {
    let parsed = serde_json::from_str::<Value>(body).ok();

    let code = parsed
        .as_ref()
        .and_then(|value| {
            value
                .get("code")
                .or_else(|| value.get("error_code"))
                .and_then(Value::as_str)
                .or_else(|| {
                    value
                        .get("error")
                        .and_then(|error| error.get("code").or_else(|| Some(error)))
                        .and_then(Value::as_str)
                })
        })
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("AUTH")
        .to_string();

    let raw = parsed
        .as_ref()
        .and_then(|value| {
            value
                .get("message")
                .and_then(Value::as_str)
                .or_else(|| value.get("error_description").and_then(Value::as_str))
                .or_else(|| value.get("msg").and_then(Value::as_str))
                .or_else(|| {
                    value
                        .get("error")
                        .and_then(|error| error.get("message").or_else(|| error.get("msg")))
                        .and_then(Value::as_str)
                })
                .or_else(|| {
                    value
                        .get("error")
                        .and_then(Value::as_str)
                        .filter(|message| !message.eq_ignore_ascii_case(&code))
                })
        })
        .unwrap_or_else(|| body.trim())
        .trim()
        .to_string();

    let raw = if raw.is_empty() {
        format!("Sign-in failed (HTTP {status}).")
    } else {
        raw
    };

    if status == 429 {
        let lower = raw.to_lowercase();
        let code_lower = code.to_lowercase();
        let email_limited = code_lower.contains("over_email_send_rate_limit")
            || lower.contains("email rate limit")
            || lower.contains("email rate limit exceeded");

        let message = if email_limited {
            "Supabase has temporarily blocked another confirmation or password-reset email. Stop retrying and wait for the email limit window to reset. Your account already exists, so use Sign in with the exact registered email. For production email delivery, configure custom SMTP in Supabase."
        } else {
            "Too many authentication requests were made from this network. Wait for the rate limit to reset, then try Sign in once. Do not repeatedly submit the form."
        };

        return ApiError::new(message, code, status);
    }

    ApiError::new(friendly_auth_error(&raw, &code), code, status)
}

fn friendly_auth_error(raw: &str, code: &str) -> String {
    let lower = raw.to_lowercase();
    let code_lower = code.to_lowercase();
    if code_lower.contains("invalid_credentials") || lower.contains("invalid login") {
        "Email or password does not match this account. Check both fields, or use Forgot? to reset your password. Registering the same email again does not change its saved password.".to_string()
    } else if code_lower.contains("email_not_confirmed") || lower.contains("not confirmed") {
        "Please verify your email first. Check your inbox for the confirmation link.".to_string()
    } else if code_lower.contains("user_already_exists") || lower.contains("already registered") {
        "An account with this email already exists. Sign in instead.".to_string()
    } else if lower.contains("password should be at least") {
        "Password must be at least 6 characters.".to_string()
    } else if lower.contains("invalid email") || lower.contains("email address") {
        "Enter a valid email address.".to_string()
    } else if code_lower.contains("over_email_send_rate_limit") || lower.contains("rate limit") {
        "Too many attempts. Wait a minute and try again.".to_string()
    } else if lower.contains("signups not allowed") || lower.contains("signup is disabled") {
        "New sign-ups are paused right now. Please try again later.".to_string()
    } else if raw.trim().is_empty() {
        "Could not complete that request. Try again.".to_string()
    } else {
        raw.to_string()
    }
}

#[cfg(test)]
mod auth_error_tests {
    use super::*;

    #[test]
    fn parses_current_gotrue_invalid_credentials_response() {
        let error = auth_error_from_body(
            400,
            r#"{"code":"invalid_credentials","message":"Invalid login credentials"}"#,
        );

        assert_eq!(error.status, 400);
        assert_eq!(error.code, "invalid_credentials");
        assert!(error.message.contains("use Forgot?"));
    }

    #[test]
    fn parses_legacy_gotrue_error_description() {
        let error = auth_error_from_body(
            400,
            r#"{"error":"invalid_grant","error_description":"Invalid login credentials"}"#,
        );

        assert_eq!(error.code, "invalid_grant");
        assert!(error.message.contains("does not change its saved password"));
    }

    #[test]
    fn parses_nested_error_objects() {
        let error = auth_error_from_body(
            400,
            r#"{"error":{"code":"invalid_credentials","message":"Invalid login credentials"}}"#,
        );

        assert_eq!(error.code, "invalid_credentials");
        assert!(error.message.contains("Email or password"));
    }

    #[test]
    fn does_not_treat_expired_refresh_tokens_as_wrong_passwords() {
        let error = auth_error_from_body(
            400,
            r#"{"error":"invalid_grant","error_description":"Refresh token has expired"}"#,
        );

        assert_eq!(error.code, "invalid_grant");
        assert_eq!(error.message, "Refresh token has expired");
        assert!(!error.message.contains("Forgot?"));
    }

    #[test]
    fn explains_supabase_email_send_rate_limit() {
        let error = auth_error_from_body(
            429,
            r#"{"code":"over_email_send_rate_limit","message":"email rate limit exceeded"}"#,
        );

        assert_eq!(error.status, 429);
        assert_eq!(error.code, "over_email_send_rate_limit");
        assert!(error.message.contains("custom SMTP"));
        assert!(error.message.contains("exact registered email"));
    }

    #[test]
    fn explains_generic_auth_rate_limit_without_claiming_password_is_wrong() {
        let error = auth_error_from_body(
            429,
            r#"{"code":"over_request_rate_limit","message":"too many requests"}"#,
        );

        assert_eq!(error.status, 429);
        assert_eq!(error.code, "over_request_rate_limit");
        assert!(error.message.contains("Wait for the rate limit to reset"));
        assert!(!error.message.contains("password"));
    }

    #[test]
    fn handles_empty_auth_error_bodies() {
        let error = auth_error_from_body(400, "");

        assert_eq!(error.status, 400);
        assert_eq!(error.code, "AUTH");
        assert!(error.message.contains("HTTP 400"));
    }
}

#[cfg(test)]
mod phone_tests {
    use super::normalize_phone;

    #[test]
    fn normalizes_indian_mobile_formats() {
        assert_eq!(
            normalize_phone("9876543210").as_deref(),
            Some("+919876543210")
        );
        assert_eq!(
            normalize_phone("+91 98765 43210").as_deref(),
            Some("+919876543210")
        );
        assert_eq!(
            normalize_phone("09876543210").as_deref(),
            Some("+919876543210")
        );
        assert_eq!(
            normalize_phone("919876543210").as_deref(),
            Some("+919876543210")
        );
    }

    #[test]
    fn rejects_invalid_indian_mobile_numbers() {
        assert_eq!(normalize_phone(""), None);
        assert_eq!(normalize_phone("12345"), None);
        assert_eq!(normalize_phone("1234567890"), None);
        assert_eq!(normalize_phone("+1 415 555 2671"), None);
    }
}
