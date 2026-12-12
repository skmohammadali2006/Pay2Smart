use dioxus::prelude::*;

use crate::app::{App, Screen};
use crate::models::Order;
use crate::ui::*;

#[component]
pub fn ResultPage(order: Order) -> Element {
    let app = use_context::<App>();
    let success = order.status == "success";
    let pending = order.status == "processing" || order.status == "created";
    let title = if success {
        "Payment successful"
    } else if pending {
        "Payment processing"
    } else {
        "Payment failed"
    };
    let subtitle = if success {
        "Your payment went through. A receipt is saved in Orders."
    } else if pending {
        "The biller is confirming this payment. We will update it shortly."
    } else {
        "The biller could not complete this payment. The amount is back in your wallet."
    };
    let order_category = if order.category_name.trim().is_empty() {
        order.category_id.clone()
    } else {
        order.category_name.clone()
    };
    let detail = if !order.biller_name.trim().is_empty() {
        order.biller_name.clone()
    } else {
        order.operator_name.clone()
    };

    rsx! {
        div { class: "screen",
            div { class: "topbar",
                div { class: "grow",
                    h1 { "Receipt" }
                    p { "Order #{order.order_no}" }
                }
                button {
                    class: "icon-btn",
                    onclick: move |_| app.reset(Screen::Home),
                    Icon { name: "x".to_string(), size: 18 }
                }
            }

            div {
                class: if success || pending { "success-ring" } else { "success-ring fail-ring" },
                div { class: "inner",
                    if success {
                        Icon { name: "check".to_string(), size: 30 }
                    } else if pending {
                        Icon { name: "clock".to_string(), size: 30 }
                    } else {
                        Icon { name: "warning".to_string(), size: 28 }
                    }
                }
            }

            h1 { class: "text-center", style: "margin:0;font-size:19px;font-weight:800;", "{title}" }
            p { class: "text-center muted small", style: "margin:6px 0 0;line-height:1.5;", "{subtitle}" }

            div { class: "summary mt-4",
                div { class: "summary-row",
                    span { class: "k", "Amount" }
                    span { class: "v", "{inr(order.amount_paise)}" }
                }
                div { class: "summary-row",
                    span { class: "k", "Service" }
                    span { class: "v", "{order_category}" }
                }
                if !detail.trim().is_empty() {
                    div { class: "summary-row",
                        span { class: "k", "Provider" }
                        span { class: "v", "{detail}" }
                    }
                }
                div { class: "summary-row",
                    span { class: "k", "Account" }
                    span { class: "v mono", "{order.account_ref}" }
                }
                if order.cashback_paise > 0 {
                    div { class: "summary-row",
                        span { class: "k", "Cashback credited" }
                        span { class: "v", "{inr(order.cashback_paise)}" }
                    }
                }
                div { class: "summary-row",
                    span { class: "k", "Status" }
                    span { class: "v", StatusPill { status: order.status.clone() } }
                }
                if let Some(reference) = order.provider_ref.clone() {
                    if !reference.trim().is_empty() {
                        div { class: "summary-row",
                            span { class: "k", "Provider reference" }
                            span { class: "v mono small", "{reference}" }
                        }
                    }
                }
                div { class: "summary-row",
                    span { class: "k", "Date" }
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
                    onclick: move |_| app.reset(Screen::Orders),
                    Icon { name: "receipt".to_string(), size: 17 }
                    "All orders"
                }
                button {
                    class: "btn primary",
                    onclick: move |_| app.reset(Screen::Home),
                    "Done"
                }
            }

            if !success && !pending {
                button {
                    class: "btn ghost mt-2",
                    onclick: move |_| app.nav(Screen::Support),
                    Icon { name: "headset".to_string(), size: 16 }
                    "Need help with this payment?"
                }
            }

            div { class: "hint text-center mt-4",
                "Order #{order.order_no} · receipt saved in the app"
            }
        }
    }
}
