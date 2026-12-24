use dioxus::document;
use dioxus::document;
use dioxus::prelude::*;

use crate::api::normalize_phone;
use crate::app::{App, Screen};
use crate::ui::*;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[component]
pub fn ProfilePage() -> Element {
    let app = use_context::<App>();
    let user = app.user();
    let Some(user) = user else {
        return rsx! {
            div { class: "screen",
                EmptyState {
                    icon: "user".to_string(),
                    title: "Signed out".to_string(),
                    text: "Sign in again to view your profile.".to_string(),
                }
            }
        };
    };

    let mut full_name = use_signal(|| user.full_name.clone());
    let mut phone = use_signal(|| user.phone.clone());
    let mut editing = use_signal(|| false);
    let mut busy = use_signal(|| false);
    let mut refreshing = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);
    let settings = app.settings.read().clone();
    let uid = user.id.clone();
    let user_for_edit = user.clone();
    let code = user.referral_code.clone();
    let initials: String = user
        .full_name
        .split_whitespace()
        .take(2)
        .filter_map(|part| part.chars().next())
        .collect::<String>()
        .to_uppercase();
    let initials = if initials.is_empty() {
        "PB".to_string()
    } else {
        initials
    };
    let has_tpin = user.has_tpin;
    let email = user.email.clone();
    let status = if user.status.is_empty() {
        "active".to_string()
    } else {
        user.status.clone()
    };

    rsx! {
        div { class: "topbar",
            div { class: "grow",
                h1 { "Profile" }
            }
            button {
                class: "icon-btn",
                onclick: move |_| app.nav(Screen::Notifications),
                style: "position:relative;",
                Icon { name: "bell".to_string(), size: 18 }
                if app.unread() > 0 {
                    span { class: "notif-dot" }
                }
            }
        }

        div { class: "screen", "data-ptr": "profile",
            div { class: "card pad profile-card",
                div { class: "profile-row",
                    div { class: "avatar", "{initials}" }
                    div { class: "list-body",
                        div { class: "list-title", style: "font-size:16px;", "{user.full_name}" }
                        div { class: "list-sub", "{email}" }
                        if !user.phone.trim().is_empty() {
                            div { class: "list-sub", "{user.phone}" }
                        }
                        div { class: "mt-2",
                            span {
                                class: if status == "active" { "pill" } else { "pill amber" },
                                "{status_label(&status)} account"
                            }
                        }
                    }
                    button {
                        class: "btn ghost sm",
                        onclick: move |_| editing.set(!editing()),
                        if editing() { "Cancel" } else { "Edit" }
                    }
                }

                if editing() {
                    div { class: "divider" }
                    label { class: "field",
                        span { class: "label", "Full name" }
                        input {
                            class: "input",
                            maxlength: "60",
                            value: "{full_name}",
                            oninput: move |e| full_name.set(e.value()),
                        }
                    }
                    label { class: "field",
                        span { class: "label", "Phone number" }
                        input {
                            class: "input",
                            r#type: "tel",
                            inputmode: "tel",
                            autocomplete: "tel",
                            maxlength: "16",
                            placeholder: "+91 98765 43210",
                            value: "{phone}",
                            oninput: move |e| phone.set(e.value()),
                        }
                        if !phone().trim().is_empty() && normalize_phone(&phone()).is_none() {
                            div { class: "hint danger-text", "Enter a valid 10-digit Indian mobile number." }
                        }
                    }
                    div { class: "field",
                        span { class: "label", "Email address" }
                        div { class: "readonly-field",
                            Icon { name: "mail".to_string(), size: 16 }
                            span { "{email}" }
                            span { class: "pill grey", "Login" }
                        }
                    }
                    if let Some(text) = error() {
                        div { class: "alert error",
                            Icon { name: "warning".to_string(), size: 16 }
                            span { "{text}" }
                        }
                    }
                    button {
                        class: "btn primary",
                        disabled: busy()
                            || full_name().trim().len() < 2
                            || normalize_phone(&phone()).is_none(),
                        onclick: move |_| {
                            if busy() { return; }
                            let Some(api) = app.client() else { return };
                            let name = full_name().trim().to_string();
                            let phone_value = match normalize_phone(&phone()) {
                                Some(value) => value,
                                None => {
                                    error.set(Some("Enter a valid 10-digit Indian mobile number.".into()));
                                    return;
                                }
                            };
                            let uid = uid.clone();
                            let base = user_for_edit.clone();
                            busy.set(true);
                            error.set(None);
                            spawn(async move {
                                match api.update_profile_for(&uid, &name, &phone_value).await {
                                    Ok(()) => {
                                        let mut updated = base;
                                        updated.full_name = name;
                                        updated.phone = phone_value;
                                        app.update_user(updated);
                                        editing.set(false);
                                        app.toast_msg("Profile updated");
                                    }
                                    Err(err) => error.set(Some(err.message)),
                                }
                                busy.set(false);
                            });
                        },
                        if busy() { "Saving…" } else { "Save changes" }
                    }
                }

                if !code.trim().is_empty() {
                    div { class: "divider" }
                    div { style: "display:flex;align-items:center;justify-content:space-between;gap:10px;",
                        div {
                            div { class: "hint", "Your referral code" }
                            div { class: "mono", style: "font-size:16px;font-weight:800;letter-spacing:.08em;", "{code}" }
                        }
                        button {
                            class: "btn soft sm",
                            onclick: move |_| {
                                let literal = serde_json::to_string(&code).unwrap_or_default();
                                document::eval(&format!("try{{navigator.clipboard.writeText({literal});}}catch(_){{}}"));
                                app.toast_msg("Referral code copied");
                            },
                            Icon { name: "copy".to_string(), size: 15 }
                            "Copy"
                        }
                    }
                    if settings.referral_bonus_paise > 0 {
                        div { class: "hint", "Share it — you and your friend each get {inr(settings.referral_bonus_paise)} after sign-up." }
                    }
                }
            }

            div { class: "section-head", h2 { "Account" } }
            div { class: "card", style: "padding:4px 14px;",
                div { class: "list",
                    button {
                        class: "list-item",
                        onclick: move |_| app.nav(Screen::Tpin),
                        div { class: "list-icon emerald", Icon { name: "lock".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Payment TPIN" }
                            div { class: "list-sub", if has_tpin { "Change the 4-digit PIN used for payments" } else { "Set a TPIN to start paying" } }
                        }
                        span { class: if has_tpin { "pill" } else { "pill amber" }, if has_tpin { "Set" } else { "Not set" } }
                        Icon { name: "chevron-right".to_string(), size: 16 }
                    }
                    button {
                        class: "list-item",
                        onclick: move |_| app.reset(Screen::Wallet),
                        div { class: "list-icon", Icon { name: "wallet".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Wallet" }
                            div { class: "list-sub", "Balance {inr(app.wallet())} · top up with UPI" }
                        }
                        Icon { name: "chevron-right".to_string(), size: 16 }
                    }
                    button {
                        class: "list-item",
                        onclick: move |_| app.reset(Screen::Orders),
                        div { class: "list-icon", Icon { name: "receipt".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "My orders" }
                            div { class: "list-sub", "Receipts and instant refunds" }
                        }
                        Icon { name: "chevron-right".to_string(), size: 16 }
                    }
                    button {
                        class: "list-item",
                        onclick: move |_| app.nav(Screen::Notifications),
                        div { class: "list-icon", Icon { name: "bell".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Notifications" }
                            div { class: "list-sub", "Payment updates and offers" }
                        }
                        if app.unread() > 0 {
                            span { class: "pill amber", "{app.unread()}" }
                        }
                        Icon { name: "chevron-right".to_string(), size: 16 }
                    }
                }
            }

            div { class: "section-head", h2 { "Help & about" } }
            div { class: "card", style: "padding:4px 14px;",
                div { class: "list",
                    button {
                        class: "list-item",
                        onclick: move |_| app.reset(Screen::Support),
                        div { class: "list-icon emerald", Icon { name: "headset".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Customer support" }
                            div { class: "list-sub", "WhatsApp chat and tracked tickets" }
                        }
                        Icon { name: "chevron-right".to_string(), size: 16 }
                    }
                    for (slug, title, icon) in [
                        ("about", "About BetaPay", "info"),
                        ("faq", "Frequently asked questions", "search"),
                        ("refunds", "Refund policy", "refresh"),
                        ("terms", "Terms & Conditions", "receipt"),
                        ("contact", "Contact us", "phone"),
                    ] {
                        button {
                            class: "list-item",
                            onclick: move |_| app.nav(Screen::Legal { slug: slug.to_string(), title: title.to_string() }),
                            div { class: "list-icon", Icon { name: icon.to_string(), size: 18 } }
                            div { class: "list-body",
                                div { class: "list-title", "{title}" }
                            }
                            Icon { name: "chevron-right".to_string(), size: 16 }
                        }
                    }
                    button {
                        class: "list-item",
                        onclick: move |_| {
                            document::eval("window.open('https://betapay.shop/privacy-policy', '_blank');");
                        },
                        div { class: "list-icon", Icon { name: "shield".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Privacy Policy" }
                            div { class: "list-sub", "How BetaPay collects and uses your information" }
                        }
                        Icon { name: "external-link".to_string(), size: 16 }
                    }
                    button {
                        class: "list-item",
                        onclick: move |_| {
                            document::eval("window.open('https://betapay.shop/delete-account', '_blank');");
                        },
                        div { class: "list-icon", Icon { name: "user-x".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Delete account" }
                            div { class: "list-sub", "Request deletion of your BetaPay account and data" }
                        }
                        Icon { name: "external-link".to_string(), size: 16 }
                    }
                }
            }

            div { class: "section-head", h2 { "App" } }
            div { class: "card", style: "padding:4px 14px;",
                div { class: "list",
                    div { class: "list-item", style: "cursor:default;",
                        div { class: "list-icon", Icon { name: "info".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Version" }
                            div { class: "list-sub", "{settings.display_name()} · v{APP_VERSION}" }
                        }
                        span { class: if settings.provider_mode == "demo" { "pill amber" } else { "pill" },
                            if settings.provider_mode == "demo" { "Demo" } else { "Live" }
                        }
                    }
                    div { class: "list-item", style: "cursor:default;",
                        div { class: "list-icon emerald", Icon { name: "shield".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "Wallet payments" }
                            div { class: "list-sub", "TPIN protected. Wallet payments only." }
                        }
                    }
                }
            }

            button {
                class: "btn danger mt-4",
                onclick: move |_| app.logout(),
                Icon { name: "logout".to_string(), size: 17 }
                "Sign out"
            }
        }

        PullToRefresh {
            on_refresh: move |_| {
                if refreshing() { return; }
                refreshing.set(true);
                spawn(async move {
                    app.refresh_home_data().await;
                    if let Some(api) = app.client() {
                        if let Ok(profile) = api.my_profile().await {
                            app.update_user(profile);
                        }
                    }
                    refreshing.set(false);
                    app.toast_msg("Profile refreshed");
                });
            }
        }
    }
}

#[component]
pub fn TpinPage(required: bool) -> Element {
    let app = use_context::<App>();
    let user = app.user();
    let has_tpin = user.as_ref().map(|u| u.has_tpin).unwrap_or(false);
    let mut old_pin = use_signal(String::new);
    let mut new_pin = use_signal(String::new);
    let mut confirm_pin = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);
    let mut refreshing = use_signal(|| false);

    let mismatch = !confirm_pin().is_empty() && new_pin() != confirm_pin();
    let can_save =
        new_pin().len() == 4 && new_pin() == confirm_pin() && (!has_tpin || old_pin().len() == 4);
    let title = if has_tpin {
        "Change TPIN"
    } else if required {
        "Set up TPIN"
    } else {
        "Create TPIN"
    };

    rsx! {
        if required {
            div { class: "topbar",
                div { class: "grow",
                    h1 { "{title}" }
                }
                span { class: "pill amber", "Required" }
            }
        } else {
            {header(app, title.to_string())}
        }

        div { class: "screen", "data-ptr": "tpin",
            if required {
                div { class: "card pad",
                    div { style: "display:flex;gap:11px;align-items:flex-start;",
                        div { class: "list-icon emerald", Icon { name: "lock".to_string(), size: 20 } }
                        div { class: "list-body",
                            div { class: "list-title", "Create your payment TPIN" }
                            div { class: "list-sub", "Finish setting up your BetaPay account with a 4-digit TPIN. It authorises every wallet payment." }
                        }
                    }
                }
            } else {
                div { class: "card pad",
                    div { style: "display:flex;gap:11px;align-items:flex-start;",
                        div { class: "list-icon emerald", Icon { name: "lock".to_string(), size: 20 } }
                        div { class: "list-body",
                            div { class: "list-title", "Keep it private" }
                            div { class: "list-sub", "Your TPIN authorises wallet debits. BetaPay staff will never ask for it." }
                        }
                    }
                }
            }

            div { class: "mt-4",
                if has_tpin {
                    label { class: "field",
                        span { class: "label", "Current TPIN" }
                        input {
                            class: "input",
                            r#type: "password",
                            inputmode: "numeric",
                            maxlength: "4",
                            placeholder: "••••",
                            value: "{old_pin}",
                            oninput: move |e| {
                                old_pin.set(e.value().chars().filter(|c| c.is_ascii_digit()).take(4).collect());
                                error.set(None);
                            },
                        }
                    }
                }
                label { class: "field",
                    span { class: "label", "New TPIN" }
                    input {
                        class: "input",
                        r#type: "password",
                        inputmode: "numeric",
                        maxlength: "4",
                        placeholder: "4 digits",
                        value: "{new_pin}",
                        oninput: move |e| {
                            new_pin.set(e.value().chars().filter(|c| c.is_ascii_digit()).take(4).collect());
                            error.set(None);
                        },
                    }
                }
                label { class: "field",
                    span { class: "label", "Confirm new TPIN" }
                    input {
                        class: "input",
                        r#type: "password",
                        inputmode: "numeric",
                        maxlength: "4",
                        placeholder: "Repeat the 4 digits",
                        value: "{confirm_pin}",
                        oninput: move |e| {
                            confirm_pin.set(e.value().chars().filter(|c| c.is_ascii_digit()).take(4).collect());
                            error.set(None);
                        },
                    }
                    if mismatch {
                        div { class: "hint danger-text", "The two TPINs do not match." }
                    }
                }

                if let Some(message) = error() {
                    div { class: "alert error",
                        Icon { name: "warning".to_string(), size: 16 }
                        span { "{message}" }
                    }
                }

                button {
                    class: "btn emerald",
                    disabled: busy() || !can_save,
                    onclick: move |_| {
                        if busy() { return; }
                        if new_pin() != confirm_pin() {
                            error.set(Some("The two TPINs do not match.".into()));
                            return;
                        }
                        let Some(api) = app.client() else { return };
                        let pin = new_pin();
                        let old = old_pin();
                        busy.set(true);
                        error.set(None);
                        spawn(async move {
                            let old_ref = if has_tpin { Some(old.as_str()) } else { None };
                            match api.set_tpin(&pin, old_ref).await {
                                Ok(()) => {
                                    if let Some(mut updated) = app.user() {
                                        updated.has_tpin = true;
                                        app.update_user(updated);
                                    }
                                    busy.set(false);
                                    if required {
                                        app.toast_msg("TPIN set. Your account is ready.");
                                        app.reset(Screen::Home);
                                    } else {
                                        app.toast_msg("TPIN saved");
                                        app.back();
                                    }
                                }
                                Err(err) => {
                                    error.set(Some(err.message));
                                    busy.set(false);
                                }
                            }
                        });
                    },
                    if busy() { "Saving…" } else { "Save TPIN" }
                }
            }

            div { class: "hint text-center mt-4",
                "Tip: avoid 1234 or 0000. You can change the TPIN anytime from Profile."
            }
        }

        PullToRefresh {
            on_refresh: move |_| {
                if refreshing() { return; }
                refreshing.set(true);
                spawn(async move {
                    app.refresh_home_data().await;
                    if let Some(api) = app.client() {
                        if let Ok(profile) = api.my_profile().await {
                            app.update_user(profile);
                        }
                    }
                    refreshing.set(false);
                    app.toast_msg("Updated");
                });
            }
        }
    }
}
