use dioxus::prelude::*;

use crate::app::{App, Screen, icon_for};
use crate::models::Order;
use crate::ui::*;

#[component]
pub fn OrdersPage() -> Element {
    let app = use_context::<App>();
    let api = app.client();
    let mut filter = use_signal(|| "all".to_string());
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);

    let api_orders = api.clone();
    let orders = use_resource(move || {
        let api = api_orders.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.orders(80).await,
                None => Err(crate::api::ApiError::offline()),
            }
        }
    });

    let listed = orders.read().clone();
    let load_error = match &listed {
        Some(Err(error)) => Some(error.message.clone()),
        _ => None,
    };
    let all = listed.clone().and_then(Result::ok).unwrap_or_default();
    let categories = app.categories.read().clone();
    let current = filter();
    let visible: Vec<Order> = all
        .iter()
        .filter(|o| o.status != "failed")
        .filter(|o| match current.as_str() {
            "success" => o.status == "success",
            "refunded" => o.status == "refunded",
            "processing" => o.status == "processing" || o.status == "created",
            _ => true,
        })
        .cloned()
        .collect();

    rsx! {
        div { class: "topbar",
            div { class: "grow",
                h1 { "Orders" }
            }
        }

        div { class: "screen", "data-ptr": "orders",
            div { class: "chips",
                for (value, label) in [
                    ("all", "All"),
                    ("success", "Successful"),
                    ("processing", "Processing"),
                    ("refunded", "Refunded"),
                ] {
                    button {
                        class: if current == value { "chip active" } else { "chip" },
                        onclick: move |_| filter.set(value.to_string()),
                        "{label}"
                    }
                }
            }

            if let Some(error) = load_error {
                div { class: "alert error mt-3",
                    Icon { name: "warning".to_string(), size: 16 }
                    span { "{error}" }
                }
                div { class: "hint text-center mt-2", "Pull down to try again." }
            } else if listed.is_none() {
                div { class: "card pad mt-3",
                    div { class: "loading",
                        div { class: "spinner" }
                        span { "Loading orders…" }
                    }
                }
            } else if visible.is_empty() {
                div { class: "mt-4",
                    EmptyState {
                        icon: "receipt".to_string(),
                        title: if all.is_empty() { "No orders yet".to_string() } else { "Nothing in this filter".to_string() },
                        text: if all.is_empty() { "Recharge a phone or pay a bill — it will show up here with a receipt.".to_string() } else { "Try the All filter to see every order.".to_string() },
                    }
                    if all.is_empty() {
                        button {
                            class: "btn primary",
                            onclick: move |_| app.reset(Screen::Home),
                            "Browse services"
                        }
                    }
                }
            } else {
                div { style: "display:flex;flex-direction:column;gap:10px;margin-top:12px;",
                    for order in &visible {
                        {
                            let detail = order.clone();
                            let category = categories.iter().find(|c| c.id == order.category_id);
                            let icon = category
                                .map(|c| icon_for(&c.icon))
                                .unwrap_or_else(|| icon_for("receipt"));
                            let name = category
                                .map(|c| c.name.clone())
                                .unwrap_or_else(|| order.display_name());
                            let provider = if !order.biller_name.trim().is_empty() {
                                order.biller_name.clone()
                            } else {
                                order.operator_name.clone()
                            };
                            rsx! {
                                button {
                                    class: "card pad",
                                    style: "text-align:left;border:1px solid var(--line);width:100%;",
                                    onclick: move |_| app.nav(Screen::OrderDetail { order: detail.clone() }),
                                    div { style: "display:flex;align-items:center;gap:12px;",
                                        div { class: "list-icon", Icon { name: icon.to_string(), size: 20 } }
                                        div { class: "list-body",
                                            div { class: "list-title", "{name}" }
                                            div { class: "list-sub",
                                                "#{order.order_no} · {order.account_ref}"
                                                if !provider.trim().is_empty() {
                                                    " · {provider}"
                                                }
                                            }
                                        }
                                        div { class: "list-right",
                                            div { class: "amount", "{inr(order.payable_paise())}" }
                                            div { class: "mt-2", StatusPill { status: order.status.clone() } }
                                        }
                                    }
                                    div { style: "display:flex;justify-content:space-between;margin-top:10px;",
                                        span { class: "small muted", "{human_time(order.created_at.as_deref())}" }
                                        span { class: "small muted",
                                            if order.cashback_paise > 0 { "Cashback {inr(order.cashback_paise)}" } else { "Wallet payment" }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        PullToRefresh {
            on_refresh: move |_| {
                if refreshing() { return; }
                refreshing.set(true);
                generation += 1;
                spawn(async move {
                    app.refresh_home_data().await;
                    refreshing.set(false);
                    app.toast_msg("Orders refreshed");
                });
            }
        }
    }
}

#[component]
pub fn OrderDetailPage(order: Order) -> Element {
    let app = use_context::<App>();
    let mut current = use_signal(|| order.clone());
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);
    let detail_id = order.id.clone();
    let pending_before = order.status == "processing" || order.status == "created";

    // The order passed from history opens instantly. Refresh quietly through
    // the recharge function so a pending Robotik order can be re-queried
    // (throttled to once per 90s by the server).
    use_effect(move || {
        let _ = generation();
        let Some(api) = app.client() else { return };
        let id = detail_id.clone();
        spawn(async move {
            refreshing.set(true);
            let result = match api.refresh_order(&id).await {
                Ok(fresh) => Ok(fresh),
                Err(_) => api.order(&id).await,
            };
            refreshing.set(false);
            if let Ok(fresh) = result {
                let settled = fresh.status == "success"
                    || fresh.status == "failed"
                    || fresh.status == "refunded";
                current.set(fresh);
                if pending_before && settled {
                    app.refresh_home_data().await;
                }
            }
        });
    });

    let order = current();
    let success = order.status == "success";
    let failed = order.status == "failed" || order.status == "refunded";
    let category = app
        .categories
        .read()
        .iter()
        .find(|c| c.id == order.category_id)
        .cloned();
    let title = category
        .as_ref()
        .map(|c| c.name.clone())
        .unwrap_or_else(|| order.display_name());
    let icon = category
        .as_ref()
        .map(|c| icon_for(&c.icon))
        .unwrap_or_else(|| icon_for("receipt"));
    let provider = if !order.biller_name.trim().is_empty() {
        order.biller_name.clone()
    } else {
        order.operator_name.clone()
    };
    let discount = order.coupon_discount_paise();

    rsx! {
        {header(app, format!("Order #{}", order.order_no))}

        div { class: "screen", "data-ptr": "order-detail",
            div { class: "card pad",
                div { style: "display:flex;align-items:center;gap:12px;",
                    div {
                        class: if success { "list-icon emerald" } else if failed { "list-icon rose" } else { "list-icon amber" },
                        Icon { name: icon.to_string(), size: 22 }
                    }
                    div { class: "list-body",
                        div { class: "list-title", "{title}" }
                        div { class: "list-sub", "{order.account_ref}" }
                    }
                    StatusPill { status: order.status.clone() }
                }
                div { class: "divider" }
                div { class: "summary-row",
                    span { class: "k", "Paid from wallet" }
                    span { class: "v", "{inr(order.payable_paise())}" }
                }
                if discount > 0 {
                    div { class: "summary-row",
                        span { class: "k", "Original amount" }
                        span { class: "v muted", "{inr(order.amount_paise)}" }
                    }
                    div { class: "summary-row",
                        span { class: "k", "Coupon discount" }
                        span { class: "v", "−{inr(discount)}" }
                    }
                }
                if !provider.trim().is_empty() {
                    div { class: "summary-row",
                        span { class: "k", "Provider" }
                        span { class: "v", "{provider}" }
                    }
                }
                if !order.operator_name.trim().is_empty() && !order.biller_name.trim().is_empty() {
                    div { class: "summary-row",
                        span { class: "k", "Operator" }
                        span { class: "v", "{order.operator_name}" }
                    }
                }
                if order.cashback_paise > 0 {
                    div { class: "summary-row",
                        span { class: "k", "Cashback" }
                        span { class: "v", "{inr(order.cashback_paise)}" }
                    }
                }
                if let Some(reference) = order.provider_ref.clone() {
                    if !reference.trim().is_empty() {
                        div { class: "summary-row",
                            span { class: "k", "Provider ref" }
                            span { class: "v mono small", "{reference}" }
                        }
                    }
                }
                div { class: "summary-row",
                    span { class: "k", "Placed" }
                    span { class: "v small", "{human_datetime(order.created_at.as_deref())}" }
                }
            }

            if let Some(reason) = order.failure_reason.clone() {
                if !reason.trim().is_empty() {
                    div { class: "alert warn mt-3",
                        Icon { name: "info".to_string(), size: 16 }
                        span { "{reason}" }
                    }
                }
            }

            div { class: "btn-row mt-4",
                button {
                    class: "btn primary",
                    onclick: move |_| app.nav(Screen::Support),
                    Icon { name: "headset".to_string(), size: 16 }
                    "Get help"
                }
            }

            div { class: "hint text-center mt-4",
                "Refunds for failed bill payments are credited to your wallet automatically."
            }
        }

        PullToRefresh {
            on_refresh: move |_| {
                if refreshing() { return; }
                generation += 1;
            }
        }
    }
}
