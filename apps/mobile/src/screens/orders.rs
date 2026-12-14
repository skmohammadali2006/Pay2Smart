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

    let api_orders = api.clone();
    let orders = use_resource(move || {
        let api = api_orders.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.orders(80).await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    let all = orders.read().clone().unwrap_or_default();
    let current = filter();
    let visible: Vec<Order> = all
        .iter()
        .filter(|o| match current.as_str() {
            "success" => o.status == "success",
            "failed" => o.status == "failed" || o.status == "refunded",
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
            button {
                class: "icon-btn",
                onclick: move |_| generation += 1,
                Icon { name: "refresh".to_string(), size: 18 }
            }
        }

        div { class: "screen",
            div { class: "chips",
                for (value, label) in [
                    ("all", "All"),
                    ("success", "Successful"),
                    ("processing", "Processing"),
                    ("failed", "Refunded"),
                ] {
                    button {
                        class: if current == value { "chip active" } else { "chip" },
                        onclick: move |_| filter.set(value.to_string()),
                        "{label}"
                    }
                }
            }

            if visible.is_empty() {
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
                            let id = order.id.clone();
                            let order_no = order.order_no;
                            let icon = icon_for(&order.category_icon);
                            let name = order.display_name();
                            let provider = if !order.biller_name.trim().is_empty() {
                                order.biller_name.clone()
                            } else {
                                order.operator_name.clone()
                            };
                            rsx! {
                                button {
                                    class: "card pad",
                                    style: "text-align:left;border:1px solid var(--line);width:100%;",
                                    onclick: move |_| app.nav(Screen::OrderDetail { id: id.clone(), order_no }),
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
                                            div { class: "amount", "{inr(order.amount_paise)}" }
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
    }
}

#[component]
pub fn OrderDetailPage(id: String, order_no: i64) -> Element {
    let app = use_context::<App>();
    let api = app.client();
    let mut generation = use_signal(|| 0u64);
    let detail_id = id.clone();
    let api_order = api.clone();
    let order = use_resource(move || {
        let api = api_order.clone();
        let id = detail_id.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.order(&id).await,
                None => Err(crate::api::ApiError::offline()),
            }
        }
    });

    let detail_state = order.read().clone();

    rsx! {
        {header(app, format!("Order #{order_no}"), "Receipt and live status".to_string())}

        div { class: "screen",
            if let Some(Ok(order)) = detail_state.clone() {
                {
                    let success = order.status == "success";
                    let failed = order.status == "failed" || order.status == "refunded";
                    rsx! {
                        div { class: "card pad",
                            div { style: "display:flex;align-items:center;gap:12px;",
                                div {
                                    class: if success { "list-icon emerald" } else if failed { "list-icon rose" } else { "list-icon amber" },
                                    Icon { name: icon_for(&order.category_icon).to_string(), size: 22 }
                                }
                                div { class: "list-body",
                                    div { class: "list-title", "{order.display_name()}" }
                                    div { class: "list-sub", "{order.account_ref}" }
                                }
                                StatusPill { status: order.status.clone() }
                            }
                            div { class: "divider" }
                            div { class: "summary-row",
                                span { class: "k", "Amount" }
                                span { class: "v", "{inr(order.amount_paise)}" }
                            }
                            if !order.biller_name.trim().is_empty() {
                                div { class: "summary-row",
                                    span { class: "k", "Provider" }
                                    span { class: "v", "{order.biller_name}" }
                                }
                            }
                            if !order.operator_name.trim().is_empty() {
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
                                class: "btn outline",
                                onclick: move |_| generation += 1,
                                Icon { name: "refresh".to_string(), size: 16 }
                                "Refresh status"
                            }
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
                }
            } else if let Some(Err(load_error)) = detail_state {
                div { class: "alert error mt-3",
                    Icon { name: "warning".to_string(), size: 16 }
                    span { "{load_error.message}" }
                }
                div { class: "btn-row mt-3",
                    button {
                        class: "btn outline",
                        onclick: move |_| generation += 1,
                        "Try again"
                    }
                    button {
                        class: "btn primary",
                        onclick: move |_| app.back(),
                        "Back"
                    }
                }
            } else {
                div { class: "card pad",
                    div { class: "loading",
                        div { class: "spinner" }
                        span { "Loading order…" }
                    }
                }
            }
        }
    }
}
