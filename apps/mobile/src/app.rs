use std::sync::atomic::{AtomicU64, Ordering};

use dioxus::document;
use dioxus::prelude::*;

use crate::android::{GlobalBackHandler, set_back_state};
use crate::api::{Api, ApiError, now_ms};
use crate::models::*;
use crate::screens;
use crate::session;
use crate::ui::*;

static IDEMPOTENCY_SEQ: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, PartialEq, Debug)]
pub struct Draft {
    pub category_id: String,
    pub category_name: String,
    pub category_icon: String,
    pub operator_code: Option<String>,
    pub operator_name: String,
    pub biller_id: Option<String>,
    pub biller_name: String,
    pub account_ref: String,
    pub circle_code: Option<String>,
    pub circle_name: String,
    pub plan_id: Option<i64>,
    pub amount_paise: i64,
    pub plan_label: String,
    pub coupon: String,
}

impl Draft {
    pub fn detail_label(&self) -> String {
        if !self.plan_label.is_empty() {
            return self.plan_label.clone();
        }
        if !self.biller_name.is_empty() {
            return self.biller_name.clone();
        }
        self.operator_name.clone()
    }
}

#[derive(Clone, PartialEq, Debug)]
pub enum Screen {
    Auth,
    Home,
    Service { category_id: String },
    Confirm { draft: Draft },
    Result { order: Order },
    Wallet,
    Orders,
    OrderDetail { order: Order },
    Support,
    Ticket { id: String, subject: String },
    Profile,
    Tpin,
    SetupTpin,
    Notifications,
    Legal { slug: String, title: String },
}

#[derive(Clone, Copy)]
pub struct App {
    pub api: Signal<Option<Api>>,
    pub session: Signal<Option<StoredSession>>,
    pub settings: Signal<PublicSettings>,
    pub wallet: Signal<i64>,
    pub categories: Signal<Vec<Category>>,
    pub banners: Signal<Vec<Banner>>,
    pub unread: Signal<usize>,
    pub stack: Signal<Vec<Screen>>,
    pub toast: Signal<Option<String>>,
    pub booting: Signal<bool>,
}

impl App {
    pub fn client(&self) -> Option<Api> {
        self.api.read().clone()
    }

    /// Reactive helpers. These share their names with the backing signals but
    /// live in the method namespace, so `app.wallet()` reads the signal.
    pub fn wallet(&self) -> i64 {
        (self.wallet)()
    }

    pub fn unread(&self) -> usize {
        (self.unread)()
    }

    pub fn booting(&self) -> bool {
        (self.booting)()
    }

    pub fn screen(&self) -> Screen {
        self.stack.read().last().cloned().unwrap_or(Screen::Home)
    }

    fn sync_back_depth(&self) {
        let stack = self.stack.read();
        let depth = stack.len();
        let at_root = matches!(
            stack.last(),
            None | Some(Screen::Home) | Some(Screen::Auth) | Some(Screen::SetupTpin)
        );
        drop(stack);
        set_back_state(depth, at_root);
    }

    pub fn nav(mut self, screen: Screen) {
        self.toast.set(None);
        self.stack.write().push(screen);
        self.sync_back_depth();
    }

    pub fn reset(mut self, screen: Screen) {
        self.toast.set(None);
        self.stack.set(vec![screen]);
        self.sync_back_depth();
    }

    pub fn back(self) {
        if matches!(self.stack.read().last(), Some(Screen::SetupTpin)) {
            // First-time TPIN setup is mandatory; only closing the app leaves it.
            return;
        }
        let mut stack = self.stack;
        if stack.read().len() > 1 {
            stack.write().pop();
        } else if self.session.read().is_some() {
            // Tabs live at stack depth 1. Back from a tab should land on Home
            // instead of closing the app; only Home itself exits.
            let top = stack.read().last().cloned();
            if !matches!(top, Some(Screen::Home)) {
                stack.set(vec![Screen::Home]);
            }
        }
        self.sync_back_depth();
    }

    pub fn toast_msg(mut self, message: impl Into<String>) {
        self.toast.set(Some(message.into()));
    }

    pub fn logout_with(mut self, message: &str) {
        session::clear();
        if let Some(api) = self.client() {
            api.set_token(None);
        }
        self.session.set(None);
        self.wallet.set(0);
        self.unread.set(0);
        self.stack.set(vec![Screen::Auth]);
        self.sync_back_depth();
        self.toast.set(Some(message.to_string()));
    }

    pub fn logout(self) {
        self.logout_with("Signed out.");
    }

    pub fn user(&self) -> Option<User> {
        self.session.read().as_ref().map(|s| s.user.clone())
    }

    pub async fn set_authenticated(mut self, auth: AuthResult) {
        let stored = StoredSession {
            access_token: auth.access_token.clone(),
            refresh_token: auth.refresh_token.clone(),
            expires_at: auth.expires_at,
            user: auth.user.clone(),
            wallet_balance: auth.wallet_balance,
        };
        if let Some(api) = self.client() {
            api.set_token(Some(auth.access_token));
        }
        session::save_and_wait(&stored).await;
        self.session.set(Some(stored));
        self.wallet.set(auth.wallet_balance);
        // A newly created account must set a TPIN before entering Home.
        self.stack.set(vec![landing_screen(&auth.user)]);
        self.sync_back_depth();
    }

    pub fn sync_balance(mut self, balance: i64) {
        self.wallet.set(balance);
        let current = self.session.read().clone();
        if let Some(mut stored) = current {
            stored.wallet_balance = balance;
            session::save(&stored);
            self.session.set(Some(stored));
        }
    }

    pub fn update_user(mut self, user: User) {
        let current = self.session.read().clone();
        if let Some(mut stored) = current {
            stored.user = user;
            session::save(&stored);
            self.session.set(Some(stored));
        }
    }

    pub async fn boot(mut self) {
        let Some(api) = self.client() else {
            splash_delay().await;
            self.booting.set(false);
            self.stack.set(vec![Screen::Auth]);
            return;
        };

        if let Ok(settings) = api.public_settings().await {
            self.settings.set(settings);
        }

        let stored = session::load().await;
        let now = now_ms() / 1000;
        let mut signed_in = false;

        if let Some(s) = stored {
            if s.expires_at > now + 60 {
                api.set_token(Some(s.access_token.clone()));
                match api.my_profile().await {
                    Ok(user) => {
                        let mut refreshed = s.clone();
                        refreshed.wallet_balance = user.wallet_balance;
                        refreshed.user = user;
                        session::save_and_wait(&refreshed).await;
                        self.session.set(Some(refreshed.clone()));
                        self.wallet.set(refreshed.wallet_balance);
                        signed_in = true;
                        self.refresh_home_data().await;
                    }
                    Err(profile_error) => {
                        if is_retryable_auth_error(&profile_error) {
                            // A temporary network/server failure is not a logout.
                            api.set_token(Some(s.access_token.clone()));
                            self.session.set(Some(s.clone()));
                            self.wallet.set(s.wallet_balance);
                            signed_in = true;
                        } else {
                            match try_refresh(&api, &s).await {
                                Ok(auth) => {
                                    self.set_authenticated(auth).await;
                                    signed_in = true;
                                    self.refresh_home_data().await;
                                }
                                Err(refresh_error) if is_retryable_auth_error(&refresh_error) => {
                                    self.session.set(Some(s.clone()));
                                    self.wallet.set(s.wallet_balance);
                                    signed_in = true;
                                }
                                Err(_) => {}
                            }
                        }
                    }
                }
            } else if !s.refresh_token.is_empty() {
                match try_refresh(&api, &s).await {
                    Ok(auth) => {
                        self.set_authenticated(auth).await;
                        signed_in = true;
                        self.refresh_home_data().await;
                    }
                    Err(refresh_error) if is_retryable_auth_error(&refresh_error) => {
                        // Keep cached state across temporary outages. The next
                        // launch will retry the refresh exchange.
                        api.set_token(Some(s.access_token.clone()));
                        self.session.set(Some(s.clone()));
                        self.wallet.set(s.wallet_balance);
                        signed_in = true;
                    }
                    Err(_) => {}
                }
            }
        }

        splash_delay().await;

        if signed_in {
            // Root starts with Auth while the stored session is restored.
            // Always replace that bootstrap route with the signed-in landing
            // screen; accounts without a TPIN must finish setup first.
            let landing = self
                .session
                .read()
                .as_ref()
                .map(|s| landing_screen(&s.user))
                .unwrap_or(Screen::Home);
            self.stack.set(vec![landing]);
            self.sync_back_depth();
        } else {
            session::clear();
            self.session.set(None);
            self.wallet.set(0);
            self.stack.set(vec![Screen::Auth]);
            self.sync_back_depth();
        }
        self.booting.set(false);
    }

    pub async fn refresh_public_data(mut self) {
        let Some(api) = self.client() else { return };
        if let Ok(settings) = api.public_settings().await {
            self.settings.set(settings);
        }
        if let Ok(categories) = api.categories().await {
            self.categories.set(categories);
        }
    }

    pub async fn refresh_home_data(mut self) {
        let Some(api) = self.client() else { return };
        if let Ok(settings) = api.public_settings().await {
            self.settings.set(settings);
        }
        if let Ok(categories) = api.categories().await {
            self.categories.set(categories);
        }
        if let Ok(wallet) = api.wallet().await {
            self.sync_balance(wallet.balance_paise);
        }
        if let Ok(banners) = api.banners().await {
            self.banners.set(banners);
        }
        if let Ok(list) = api.notifications(20).await {
            self.unread
                .set(list.iter().filter(|n| n.read_at.is_none()).count());
        }
    }
}

async fn try_refresh(api: &Api, stored: &StoredSession) -> Result<AuthResult, ApiError> {
    if stored.refresh_token.is_empty() {
        return Err(ApiError::new(
            "No refresh token is available.",
            "SESSION_EXPIRED",
            401,
        ));
    }
    api.refresh(&stored.refresh_token).await
}

fn is_retryable_auth_error(error: &ApiError) -> bool {
    error.status == 0 || error.status == 429 || error.status >= 500
}

async fn splash_delay() {
    let mut eval =
        document::eval("(async()=>{await new Promise(r=>setTimeout(r,700));dioxus.send(true);})()");
    let _ = eval.recv::<bool>().await;
}

pub fn idempotency_key(user_id: &str) -> String {
    let tag: String = user_id.chars().take(8).collect();
    let seq = IDEMPOTENCY_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("app-{}-{}-{}", now_ms(), tag, seq)
}

pub fn group_categories(categories: &[Category]) -> Vec<(String, Vec<Category>)> {
    let mut groups: Vec<(String, Vec<Category>)> = Vec::new();
    for category in categories {
        match groups
            .iter_mut()
            .find(|(name, _)| name == &category.group_name)
        {
            Some((_, list)) => list.push(category.clone()),
            None => groups.push((category.group_name.clone(), vec![category.clone()])),
        }
    }
    groups
}

pub fn icon_for(icon: &str) -> &'static str {
    match icon {
        "smartphone" => "smartphone",
        "car" => "car",
        "satellite-dish" => "satellite",
        "plug-zap" => "plug",
        "zap" => "zap",
        "credit-card" => "credit-card",
        "landmark" => "landmark",
        "flame" | "flame-kindling" => "flame",
        "smartphone-charging" => "smartphone",
        "phone" => "phone",
        "wifi" => "wifi",
        "droplets" => "droplets",
        "tv" => "tv",
        "shield-check" => "shield",
        "train-front" => "train",
        "gift" => "gift",
        "receipt-text" => "receipt",
        "building" => "building",
        "users" => "users",
        "graduation-cap" => "graduation",
        "heart-handshake" | "heart-pulse" => "heart",
        "ticket" => "ticket",
        _ => "receipt",
    }
}

/// Where a signed-in account lands: Home once a TPIN exists, otherwise the
/// mandatory first-time TPIN setup screen.
fn landing_screen(user: &User) -> Screen {
    if user.has_tpin {
        Screen::Home
    } else {
        Screen::SetupTpin
    }
}

#[component]
pub fn Root() -> Element {
    let api = use_signal(|| Api::from_env().ok());
    let session = use_signal(|| None::<StoredSession>);
    let settings = use_signal(PublicSettings::default);
    let wallet = use_signal(|| 0i64);
    let categories = use_signal(Vec::<Category>::new);
    let banners = use_signal(Vec::<Banner>::new);
    let unread = use_signal(|| 0usize);
    let stack = use_signal(|| vec![Screen::Auth]);
    let toast = use_signal(|| None::<String>);
    let booting = use_signal(|| true);
    let mut state = use_context_provider(|| App {
        api,
        session,
        settings,
        wallet,
        categories,
        banners,
        unread,
        stack,
        toast,
        booting,
    });

    // Startup/session restoration must run once per Root instance.
    // Do not use use_effect here: reading the navigation stack inside an effect
    // subscribes it to navigation changes and reruns boot(), which resets every
    // destination back to Home after a button press.
    use_hook(move || {
        let stack = state.stack.read();
        let at_root = matches!(
            stack.last(),
            None | Some(Screen::Home) | Some(Screen::Auth) | Some(Screen::SetupTpin)
        );
        set_back_state(stack.len(), at_root);
        drop(stack);
        spawn(async move {
            state.boot().await;
        });
    });

    use_hook(|| {
        document::eval(
            "try{var m=document.querySelector('meta[name=viewport]');if(!m){m=document.createElement('meta');m.name='viewport';document.head.appendChild(m);}m.content='width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';}catch(_){}",
        );
    });

    let font_css = crate::fonts::font_css();

    if state.booting() {
        let splash_tagline = brand_copy(state.settings.read().app_tagline.trim());
        return rsx! {
            style { dangerous_inner_html: "{font_css}" }
            style { dangerous_inner_html: "{APP_CSS}" }
            div { class: "app splash-app",
                div { class: "splash",
                    div { class: "splash-logo",
                        svg { view_box: "0 0 486 298", width: "72", height: "44.1",
                            path { d: "{LOGO_MARK_PATH}", fill: "var(--paper)", fill_rule: "evenodd" }
                        }
                    }
                    div { class: "splash-title", "Pay2Smart" }
                    if !splash_tagline.is_empty() {
                        div { class: "splash-sub", "{splash_tagline}" }
                    }
                    div { class: "splash-bar", div { class: "splash-bar-fill" } }
                }
            }
        };
    }

    let screen = state.screen();
    let page: Element = match screen.clone() {
        Screen::Auth => rsx! { screens::auth::AuthPage {} },
        Screen::Home => rsx! { screens::home::HomePage {} },
        Screen::Service { category_id } => rsx! { screens::service::ServicePage { category_id } },
        Screen::Confirm { draft } => rsx! { screens::confirm::ConfirmPage { draft } },
        Screen::Result { order } => rsx! { screens::result::ResultPage { order } },
        Screen::Wallet => rsx! { screens::wallet::WalletPage {} },
        Screen::Orders => rsx! { screens::orders::OrdersPage {} },
        Screen::OrderDetail { order } => {
            rsx! { screens::orders::OrderDetailPage { order } }
        }
        Screen::Support => rsx! { screens::support::SupportPage {} },
        Screen::Ticket { id, subject } => rsx! { screens::support::TicketPage { id, subject } },
        Screen::Profile => rsx! { screens::profile::ProfilePage {} },
        Screen::Tpin => rsx! { screens::profile::TpinPage { required: false } },
        Screen::SetupTpin => rsx! { screens::profile::TpinPage { required: true } },
        Screen::Notifications => rsx! { screens::notifications::NotificationsPage {} },
        Screen::Legal { slug, title } => rsx! { screens::legal::LegalPage { slug, title } },
    };

    let signed_in = state.session.read().is_some();
    let show_nav = signed_in && !matches!(screen, Screen::Auth | Screen::SetupTpin);
    let toast = state.toast.read().clone();

    rsx! {
        style { dangerous_inner_html: "{font_css}" }
        style { dangerous_inner_html: "{APP_CSS}" }
        div { class: if show_nav { "app with-nav" } else { "app" },
            GlobalBackHandler {}
            {page}
            if show_nav {
                BottomNav { active: screen }
            }
            if let Some(message) = toast {
                div {
                    class: "toast",
                    onclick: move |_| state.toast.set(None),
                    span { "{message}" }
                    span { class: "toast-x", "×" }
                }
            }
        }
    }
}

#[component]
fn BottomNav(active: Screen) -> Element {
    let app = use_context::<App>();
    let signed_in = app.session.read().is_some();
    if !signed_in {
        return rsx! {};
    }

    let items: [(&str, &str, Screen); 5] = [
        ("home", "Home", Screen::Home),
        ("receipt", "Orders", Screen::Orders),
        ("wallet", "Wallet", Screen::Wallet),
        ("headset", "Support", Screen::Support),
        ("user", "Profile", Screen::Profile),
    ];

    rsx! {
        nav { class: "bottom-nav",
            for (icon, label, target) in items {
                {
                    let is_active = match (&target, &active) {
                        (Screen::Home, Screen::Home) => true,
                        (Screen::Orders, Screen::Orders) => true,
                        (Screen::Wallet, Screen::Wallet) => true,
                        (Screen::Support, Screen::Support) => true,
                        (Screen::Profile, Screen::Profile) => true,
                        _ => false,
                    };
                    let target = target.clone();
                    rsx! {
                        button {
                            class: if is_active { "nav-item active" } else { "nav-item" },
                            onclick: move |_| app.reset(target.clone()),
                            Icon { name: icon.to_string(), size: 21 }
                            span { "{label}" }
                            span { class: "nav-dot" }
                        }
                    }
                }
            }
        }
    }
}
