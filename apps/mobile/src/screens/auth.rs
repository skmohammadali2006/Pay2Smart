use dioxus::prelude::*;

use crate::api::normalize_phone;
use crate::app::{App, Screen};
use crate::ui::*;

#[component]
pub fn AuthPage() -> Element {
    let app = use_context::<App>();
    let settings = app.settings.read().clone();
    let configured = app.client().is_some();
    let signup_enabled = settings.signup_enabled;

    let mut mode = use_signal(|| "login".to_string());
    let mut email = use_signal(String::new);
    let mut phone = use_signal(String::new);
    let mut password = use_signal(String::new);
    let mut show_password = use_signal(|| false);
    let mut name = use_signal(String::new);
    let mut referral = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);
    let mut notice = use_signal(|| None::<String>);
    let mut reset_open = use_signal(|| false);
    let mut reset_email = use_signal(String::new);
    let mut reset_busy = use_signal(|| false);
    let mut refreshing = use_signal(|| false);

    let current = mode();
    let is_signup = current == "signup";
    let can_submit = configured
        && !busy()
        && normalize_phone(&phone()).is_some()
        && email().trim().contains('@')
        && password().len() >= 6
        && (!is_signup || (name().trim().len() >= 2 && signup_enabled));

    let brand = settings.display_name();

    rsx! {
        div { class: "auth-page", "data-ptr": "auth",
            div { class: "auth-shell",
                div { class: "auth-top",
                    div { class: "auth-logo",
                        svg { view_box: "0 0 486 298", width: "32", height: "19.6",
                            path { d: "{LOGO_MARK_PATH}", fill: "currentColor", fill_rule: "evenodd" }
                        }
                    }
                    span { class: "auth-brand", "{brand}" }
                }

                div { class: "auth-intro",
                    h1 { class: "auth-title",
                        if is_signup { "Create your account" } else { "Welcome back" }
                    }
                    p { class: "auth-tagline",
                        if is_signup {
                            "Set up your wallet in a minute. Every recharge and bill, in one place."
                        } else {
                            "Sign in to pay bills, recharge, and track every order."
                        }
                    }
                }

                div { class: "seg",
                    button {
                        class: if !is_signup { "seg-item active" } else { "seg-item" },
                        onclick: move |_| {
                            mode.set("login".into());
                            error.set(None);
                            notice.set(None);
                        },
                        "Sign in"
                    }
                    button {
                        class: if is_signup { "seg-item active" } else { "seg-item" },
                        onclick: move |_| {
                            mode.set("signup".into());
                            error.set(None);
                            notice.set(None);
                        },
                        "Create account"
                    }
                }

                if !configured {
                    div { class: "alert warn mt-3",
                        Icon { name: "warning".to_string(), size: 16 }
                        span { "This build is not connected to Supabase yet. Add the project URL and anon key, then rebuild." }
                    }
                }

                if let Some(message) = notice() {
                    div { class: "alert success mt-3",
                        Icon { name: "check".to_string(), size: 16 }
                        span { "{message}" }
                    }
                }
                if let Some(message) = error() {
                    div { class: "alert error mt-3",
                        Icon { name: "warning".to_string(), size: 16 }
                        span { "{message}" }
                    }
                }
                if is_signup && !signup_enabled {
                    div { class: "alert warn mt-3",
                        Icon { name: "info".to_string(), size: 16 }
                        span { "New accounts are paused right now. Please try again later or contact support." }
                    }
                }

                label { class: "field mt-3",
                    span { class: "label",
                        "Mobile number"
                        span { class: "hint", "Required" }
                    }
                    div { class: "input-icon",
                        Icon { name: "smartphone".to_string(), size: 17 }
                        input {
                            class: "input with-icon",
                            r#type: "tel",
                            inputmode: "tel",
                            autocomplete: "tel",
                            placeholder: "+91 98765 43210",
                            value: "{phone}",
                            disabled: busy(),
                            oninput: move |e| {
                                phone.set(e.value());
                                error.set(None);
                            },
                        }
                    }
                    if !phone().trim().is_empty() && normalize_phone(&phone()).is_none() {
                        div { class: "hint danger-text", "Enter a valid 10-digit Indian mobile number." }
                    }
                }

                label { class: "field",
                    span { class: "label", "Email address" }
                    div { class: "input-icon",
                        Icon { name: "mail".to_string(), size: 17 }
                        input {
                            class: "input with-icon",
                            r#type: "email",
                            inputmode: "email",
                            autocomplete: "email",
                            placeholder: "you@example.com",
                            value: "{email}",
                            disabled: busy(),
                            oninput: move |e| {
                                email.set(e.value());
                                error.set(None);
                            },
                        }
                    }
                }

                label { class: "field",
                    span { class: "label",
                        "Password"
                        if !is_signup {
                            button {
                                class: "label-link",
                                r#type: "button",
                                onclick: move |_| {
                                    reset_email.set(email());
                                    reset_open.set(!reset_open());
                                    error.set(None);
                                },
                                "Forgot?"
                            }
                        }
                    }
                    div { class: "input-icon",
                        Icon { name: "lock".to_string(), size: 17 }
                        input {
                            class: "input with-icon",
                            r#type: if show_password() { "text" } else { "password" },
                            autocomplete: if is_signup { "new-password" } else { "current-password" },
                            placeholder: if is_signup { "At least 6 characters" } else { "Your password" },
                            value: "{password}",
                            disabled: busy(),
                            oninput: move |e| {
                                password.set(e.value());
                                error.set(None);
                            },
                        }
                        button {
                            class: "input-action",
                            r#type: "button",
                            onclick: move |_| show_password.set(!show_password()),
                            Icon {
                                name: if show_password() { "eye-off".to_string() } else { "eye".to_string() },
                                size: 18
                            }
                        }
                    }
                }

                if is_signup {
                    label { class: "field",
                        span { class: "label", "Full name" }
                        div { class: "input-icon",
                            Icon { name: "user".to_string(), size: 17 }
                            input {
                                class: "input with-icon",
                                autocomplete: "name",
                                placeholder: "Asha Verma",
                                value: "{name}",
                                disabled: busy(),
                                oninput: move |e| {
                                    name.set(e.value());
                                    error.set(None);
                                },
                            }
                        }
                    }
                    label { class: "field",
                        span { class: "label",
                            "Referral code"
                            span { class: "hint", "Optional" }
                        }
                        input {
                            class: "input",
                            placeholder: "e.g. ASHA1234",
                            value: "{referral}",
                            disabled: busy(),
                            oninput: move |e| {
                                referral.set(e.value().to_uppercase());
                                error.set(None);
                            },
                        }
                    }
                }

                if reset_open() {
                    div { class: "reset-box",
                        div { class: "reset-title", "Reset your password" }
                        div { class: "hint", "We will email you a reset link." }
                        input {
                            class: "input mt-2",
                            r#type: "email",
                            inputmode: "email",
                            placeholder: "Your account email",
                            value: "{reset_email}",
                            disabled: reset_busy(),
                            oninput: move |e| reset_email.set(e.value()),
                        }
                        button {
                            class: "btn outline sm mt-2",
                            disabled: reset_busy() || !reset_email().contains('@'),
                            onclick: move |_| {
                                if reset_busy() { return; }
                                let Some(api) = app.client() else { return };
                                let target = reset_email().trim().to_string();
                                reset_busy.set(true);
                                spawn(async move {
                                    match api.request_password_reset(&target).await {
                                        Ok(()) => {
                                            reset_open.set(false);
                                            notice.set(Some("Reset link sent. Check your inbox and spam folder.".into()));
                                        }
                                        Err(err) => error.set(Some(err.message)),
                                    }
                                    reset_busy.set(false);
                                });
                            },
                            if reset_busy() { "Sending…" } else { "Send reset link" }
                        }
                    }
                }

                button {
                    class: "btn emerald mt-3 auth-submit",
                    disabled: !can_submit,
                    onclick: move |_| {
                        if busy() { return; }
                        let Some(api) = app.client() else {
                            error.set(Some("Pay2Smart is not configured.".into()));
                            return;
                        };
                        let email_value = email().trim().to_string();
                        let phone_value = match normalize_phone(&phone()) {
                            Some(value) => value,
                            None => {
                                error.set(Some("Enter a valid 10-digit Indian mobile number.".into()));
                                return;
                            }
                        };
                        let password_value = password();
                        let name_value = name().trim().to_string();
                        let referral_value = referral().trim().to_string();
                        busy.set(true);
                        error.set(None);
                        notice.set(None);
                        spawn(async move {
                            if is_signup {
                                match api
                                    .sign_up(
                                        &email_value,
                                        &password_value,
                                        &phone_value,
                                        &name_value,
                                        &referral_value,
                                    )
                                    .await
                                {
                                    Ok(result) => {
                                        if let Some(auth) = result.session {
                                            busy.set(false);
                                            app.set_authenticated(auth).await;
                                            app.refresh_home_data().await;
                                        } else {
                                            busy.set(false);
                                            mode.set("login".into());
                                            notice.set(Some(format!(
                                                "Check the inbox for {} for a confirmation link. If you already verified this email or no new link arrives, switch to Sign in and use Forgot? to reset your password.",
                                                result.email
                                            )));
                                        }
                                    }
                                    Err(err) => {
                                        error.set(Some(err.message));
                                        busy.set(false);
                                    }
                                }
                            } else {
                                match api
                                    .sign_in(&email_value, &password_value, &phone_value)
                                    .await
                                {
                                    Ok(auth) => {
                                        busy.set(false);
                                        app.set_authenticated(auth).await;
                                        app.refresh_home_data().await;
                                    }
                                    Err(err) => {
                                        error.set(Some(err.message));
                                        busy.set(false);
                                    }
                                }
                            }
                        });
                    },
                    if busy() {
                        span { class: "btn-spinner" }
                        "Please wait…"
                    } else if is_signup {
                        "Create my account"
                        Icon { name: "arrow-right".to_string(), size: 18 }
                    } else {
                        "Sign in"
                        Icon { name: "arrow-right".to_string(), size: 18 }
                    }
                }

                div { class: "auth-legal",
                    "By continuing you agree to our "
                    button {
                        class: "legal-link",
                        onclick: move |_| app.nav(Screen::Legal { slug: "terms".into(), title: "Terms & Conditions".into() }),
                        "Terms"
                    }
                    " and "
                    button {
                        class: "legal-link",
                        onclick: move |_| app.nav(Screen::Legal { slug: "privacy".into(), title: "Privacy Policy".into() }),
                        "Privacy Policy"
                    }
                    "."
                }
            }

            PullToRefresh {
                on_refresh: move |_| {
                    if refreshing() { return; }
                    refreshing.set(true);
                    spawn(async move {
                        app.refresh_public_data().await;
                        refreshing.set(false);
                        app.toast_msg("Updated");
                    });
                }
            }
        }
    }
}
