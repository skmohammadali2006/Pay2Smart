use dioxus::prelude::*;

use crate::app::{App, Draft, Screen, idempotency_key};
use crate::models::Coupon;
use crate::ui::*;

#[component]
pub fn ConfirmPage(draft: Draft) -> Element {
    let mut app = use_context::<App>();
    let user = app.user();
    let has_tpin = user.as_ref().map(|u| u.has_tpin).unwrap_or(false);
    let user_id = user.as_ref().map(|u| u.id.clone()).unwrap_or_default();

    let mut coupon_code = use_signal(String::new);
    let mut coupon = use_signal(|| None::<Coupon>);
    let mut coupon_busy = use_signal(|| false);
    let mut coupon_error = use_signal(|| None::<String>);
    let mut tpin = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut refreshing = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);

    let key = use_hook(move || idempotency_key(&user_id));

    let applied = coupon();
    let coupon_amount = draft.amount_paise;
    let coupon_category = draft.category_id.clone();
    let discount = applied
        .as_ref()
        .map(|c| c.discount_for(draft.amount_paise, &draft.category_id))
        .unwrap_or(0);
    let fallback_cashback =
        (draft.amount_paise * app.settings.read().cashback_percent_bps) / 10_000;
    let payable = (draft.amount_paise - discount).max(0);
    // Coupons reduce the payable amount; automatic cashback is only granted
    // when no coupon is applied (server enforces the same rule).
    let cashback = if applied.is_some() {
        0
    } else {
        fallback_cashback
    };
    let balance = app.wallet();
    let short = balance < payable;

    let draft_cat = draft.category_id.clone();
    let draft_operator = draft.operator_code.clone();
    let draft_biller = draft.biller_id.clone();
    let draft_account = draft.account_ref.clone();
    let draft_circle = draft.circle_code.clone();
    let draft_plan = draft.plan_id;
    let draft_amount = draft.amount_paise;

    rsx! {
        {header(app, "Confirm payment".to_string())}

        div { class: "screen", "data-ptr": "confirm",
            div { class: "card pad",
                div { style: "display:flex;gap:12px;align-items:center;",
                    div { class: "list-icon emerald",
                        Icon { name: crate::app::icon_for(&draft.category_icon).to_string(), size: 22 }
                    }
                    div { class: "list-body",
                        div { class: "list-title", "{draft.category_name}" }
                        div { class: "list-sub", "{draft.detail_label()}" }
                    }
                    StatusPill { status: "pending".to_string() }
                }
                div { class: "divider" }
                div { class: "summary-row",
                    span { class: "k", "Account" }
                    span { class: "v mono", "{draft.account_ref}" }
                }
                if !draft.operator_name.is_empty() {
                    div { class: "summary-row",
                        span { class: "k", "Operator" }
                        span { class: "v", "{draft.operator_name}" }
                    }
                }
                if !draft.biller_name.is_empty() {
                    div { class: "summary-row",
                        span { class: "k", "Provider" }
                        span { class: "v", "{draft.biller_name}" }
                    }
                }
                if !draft.circle_name.is_empty() {
                    div { class: "summary-row",
                        span { class: "k", "Circle" }
                        span { class: "v", "{draft.circle_name}" }
                    }
                }
                if !draft.plan_label.is_empty() {
                    div { class: "summary-row",
                        span { class: "k", "Plan" }
                        span { class: "v", "{draft.plan_label}" }
                    }
                }
                div { class: "summary-row total",
                    span { class: "k", "Payable from wallet" }
                    span { class: "v", "{inr(payable)}" }
                }
            }

            div { class: "notice-card mt-3",
                div { style: "display:flex;gap:8px;",
                    Icon { name: "wallet".to_string(), size: 15 }
                    span {
                        "Wallet balance: "
                        strong { "{inr(balance)}" }
                        if short { " — not enough for this payment. Add money first." }
                    }
                }
            }
            if short {
                button {
                    class: "btn soft mt-2",
                    onclick: move |_| app.nav(Screen::Wallet),
                    Icon { name: "plus".to_string(), size: 16 }
                    "Add money to wallet"
                }
            }

            div { class: "section-head",
                h2 { "Have a coupon?" }
                span { class: "hint", "Optional" }
            }
            if let Some(found) = applied {
                div { class: "card pad",
                    div { style: "display:flex;align-items:center;gap:12px;",
                        div { class: "list-icon emerald", Icon { name: "ticket-percent".to_string(), size: 20 } }
                        div { class: "list-body",
                            div { class: "list-title", "{found.code}" }
                            div { class: "list-sub", "{found.title}" }
                        }
                        button {
                            class: "btn ghost sm",
                            onclick: move |_| {
                                coupon.set(None);
                                coupon_code.set(String::new());
                            },
                            "Remove"
                        }
                    }
                    div { class: "summary-row mt-2",
                        span { class: "k", "Coupon discount" }
                        span { class: "v", "−{inr(discount)}" }
                    }
                    div { class: "summary-row",
                        span { class: "k", "Final payable" }
                        span { class: "v", "{inr(payable)}" }
                    }
                }
            } else {
                div { class: "card pad",
                    div { style: "display:flex;gap:9px;",
                        input {
                            class: "input",
                            style: "flex:1;text-transform:uppercase;",
                            placeholder: "Coupon code",
                            value: "{coupon_code}",
                            disabled: coupon_busy(),
                            oninput: move |e| {
                                coupon_code.set(e.value().to_uppercase());
                                coupon_error.set(None);
                            },
                        }
                        button {
                            class: "btn primary sm",
                            style: "height:52px;",
                            disabled: coupon_busy() || coupon_code().trim().len() < 3,
                            onclick: move |_| {
                                let code = coupon_code().trim().to_string();
                                if code.is_empty() { return; }
                                let coupon_category = coupon_category.clone();
                                let Some(api) = app.client() else { return };
                                coupon_busy.set(true);
                                coupon_error.set(None);
                                spawn(async move {
                                    match api.coupon(&code).await {
                                        Ok(Some(found)) => {
                                            if found.discount_for(coupon_amount, &coupon_category) <= 0 {
                                                coupon_error.set(Some(found.description.clone()));
                                            } else {
                                                coupon.set(Some(found));
                                            }
                                        }
                                        Ok(None) => coupon_error.set(Some("That coupon is not valid.".into())),
                                        Err(err) => coupon_error.set(Some(err.message)),
                                    }
                                    coupon_busy.set(false);
                                });
                            },
                            "Apply"
                        }
                    }
                    if let Some(message) = coupon_error() {
                        div { class: "hint danger-text", "{message}" }
                    }
                }
            }

            if !has_tpin {
                div { class: "card pad mt-3",
                    div { style: "display:flex;gap:10px;align-items:center;",
                        div { class: "list-icon amber", Icon { name: "lock".to_string(), size: 20 } }
                        div { class: "list-body",
                            div { class: "list-title", "Set a 4-digit TPIN" }
                            div { class: "list-sub", "You need a TPIN before your first payment. It authorises every wallet debit." }
                        }
                    }
                    button {
                        class: "btn primary mt-3",
                        onclick: move |_| app.nav(Screen::Tpin),
                        Icon { name: "key".to_string(), size: 17 }
                        "Create TPIN"
                    }
                }
            } else {
                div { class: "section-head",
                    h2 { "Enter TPIN" }
                    span { class: "hint", "4 digits" }
                }
                div { class: "tpin",
                    for index in 0..4usize {
                        div {
                            class: if tpin().len() > index { "tpin-box filled" } else { "tpin-box" },
                            if tpin().len() > index { "•" } else { "" }
                        }
                    }
                }
                div {
                    style: "display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:340px;margin:14px auto 0;",
                    for digit in 1..=9u8 {
                        button {
                            class: "btn outline",
                            style: "min-height:50px;font-size:18px;font-weight:700;",
                            onclick: move |_| {
                                if tpin().len() < 4 {
                                    let mut next = tpin();
                                    next.push((b'0' + digit) as char);
                                    tpin.set(next);
                                    error.set(None);
                                }
                            },
                            "{digit}"
                        }
                    }
                    button {
                        class: "btn ghost",
                        style: "min-height:50px;",
                        onclick: move |_| tpin.set(String::new()),
                        "Clear"
                    }
                    button {
                        class: "btn outline",
                        style: "min-height:50px;font-size:18px;font-weight:700;",
                        onclick: move |_| {
                            if tpin().len() < 4 {
                                let mut next = tpin();
                                next.push('0');
                                tpin.set(next);
                                error.set(None);
                            }
                        },
                        "0"
                    }
                    button {
                        class: "btn ghost",
                        style: "min-height:50px;",
                        onclick: move |_| {
                            let mut next = tpin();
                            next.pop();
                            tpin.set(next);
                        },
                        Icon { name: "arrow-left".to_string(), size: 18 }
                    }
                }

                if let Some(message) = error() {
                    div { class: "alert error mt-3",
                        Icon { name: "warning".to_string(), size: 16 }
                        span { "{message}" }
                    }
                }

                button {
                    class: "btn emerald mt-3",
                    disabled: busy() || tpin().len() != 4 || short || !has_tpin,
                    onclick: move |_| {
                        if busy() { return; }
                        let pin = tpin();
                        if pin.len() != 4 {
                            error.set(Some("Enter your 4-digit TPIN.".into()));
                            return;
                        }
                        let Some(api) = app.client() else { return };
                        let coupon_value = coupon().map(|c| c.code).unwrap_or_default();
                        busy.set(true);
                        error.set(None);
                        let category = draft_cat.clone();
                        let operator = draft_operator.clone();
                        let biller = draft_biller.clone();
                        let account = draft_account.clone();
                        let circle = draft_circle.clone();
                        let key = key.clone();
                        spawn(async move {
                            match api
                                .create_recharge(
                                    &category,
                                    operator.as_deref(),
                                    biller.as_deref(),
                                    &account,
                                    circle.as_deref(),
                                    draft_plan,
                                    draft_amount,
                                    &coupon_value,
                                    &pin,
                                    &key,
                                )
                                .await
                            {
                                Ok(order) => {
                                    busy.set(false);
                                    if let Some(balance) = order.wallet_balance {
                                        app.sync_balance(balance);
                                    }
                                    app.stack.set(vec![
                                        Screen::Home,
                                        Screen::Result { order },
                                    ]);
                                    app.refresh_home_data().await;
                                }
                                Err(err) => {
                                    if err.code == "INVALID_TPIN" {
                                        tpin.set(String::new());
                                    }
                                    error.set(Some(err.message));
                                    busy.set(false);
                                }
                            }
                        });
                    },
                    if busy() {
                        "Processing payment…"
                    } else {
                        "Pay {inr(payable)} from wallet"
                    }
                }

                if cashback > 0 {
                    div { class: "hint text-center mt-2",
                        "{inr(cashback)} cashback will be credited to your wallet after a successful payment."
                    }
                }
            }

            div { class: "hint text-center mt-4",
                "Payments are protected by your TPIN. BetaPay never stores your biller passwords."
            }
        }

        PullToRefresh {
            on_refresh: move |_| {
                if refreshing() { return; }
                refreshing.set(true);
                spawn(async move {
                    app.refresh_home_data().await;
                    refreshing.set(false);
                    app.toast_msg("Payment details refreshed");
                });
            }
        }
    }
}
