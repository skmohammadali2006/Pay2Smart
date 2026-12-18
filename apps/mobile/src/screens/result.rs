use dioxus::document;
use dioxus::prelude::*;

use crate::app::{App, Screen};
use crate::models::Order;
use crate::ui::*;

#[component]
pub fn ResultPage(order: Order) -> Element {
    let app = use_context::<App>();
    let mut current = use_signal(|| order.clone());
    let mut refreshing = use_signal(|| false);
    let order = current();
    let order_id = order.id.clone();
    let success = order.status == "success";
    let pending = order.status == "processing" || order.status == "created";
    let service_title = if order.category_id == "mobile" {
        "Recharge successful".to_string()
    } else {
        format!("{} payment successful", order.display_name())
    };
    let title = if success {
        service_title.as_str()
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

    use_hook(move || {
        if success {
            let _ = document::eval(
                r#"(()=>{try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const c=new C();const play=()=>{const t=c.currentTime;[659.25,880,1174.66].forEach((f,i)=>{const o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(0.0001,t+i*.12);g.gain.exponentialRampToValueAtTime(.12,t+i*.12+.025);g.gain.exponentialRampToValueAtTime(.0001,t+i*.12+.18);o.connect(g);g.connect(c.destination);o.start(t+i*.12);o.stop(t+i*.12+.2)});setTimeout(()=>c.close(),700)};if(c.state==='suspended')c.resume().then(play).catch(()=>{});else play()}catch(_){}})()"#,
            );
        }
    });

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

            div { class: "card pad mt-3", style: "text-align:center;padding:24px 18px;",
                div {
                    class: if success || pending { "success-ring" } else { "success-ring fail-ring" },
                    style: "margin-top:0;",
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

                h1 { class: "text-center", style: "margin:0;font-size:20px;font-weight:800;", "{title}" }
                p { class: "text-center muted small", style: "margin:7px 0 0;line-height:1.5;", "{subtitle}" }
                if success {
                    div { style: "margin-top:14px;font-size:25px;font-weight:800;letter-spacing:-.5px;", "{inr(order.payable_paise())}" }
                    div { class: "small muted", "{order_category}" }
                }
            }

            div { class: "summary mt-3",
                div { class: "summary-row",
                    span { class: "k", "Paid from wallet" }
                    span { class: "v", "{inr(order.payable_paise())}" }
                }
                if order.coupon_discount_paise() > 0 {
                    div { class: "summary-row",
                        span { class: "k", "Coupon discount" }
                        span { class: "v", "−{inr(order.coupon_discount_paise())}" }
                    }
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

            if pending {
                button {
                    class: "btn ghost mt-2",
                    disabled: refreshing(),
                    onclick: move |_| {
                        if refreshing() { return; }
                        let Some(api) = app.client() else { return };
                        let id = order_id.clone();
                        refreshing.set(true);
                        spawn(async move {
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
                                if settled {
                                    app.refresh_home_data().await;
                                }
                            }
                        });
                    },
                    Icon { name: "refresh".to_string(), size: 16 }
                    if refreshing() { "Checking…" } else { "Refresh status" }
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
