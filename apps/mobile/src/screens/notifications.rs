use dioxus::document;
use dioxus::prelude::*;

use crate::app::{App, Screen};
use crate::models::brand_copy;
use crate::ui::*;

#[component]
pub fn NotificationsPage() -> Element {
    let mut app = use_context::<App>();
    let api = app.client();
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);

    let api_list = api.clone();
    let items = use_resource(move || {
        let api = api_list.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.notifications(50).await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    use_hook(move || {
        let Some(api) = app.client() else { return };
        spawn(async move {
            if api.mark_notifications_read().await.is_ok() {
                app.unread.set(0);
                generation += 1;
            }
        });
    });

    let list = items.read().clone().unwrap_or_default();
    let new_count = list.iter().filter(|n| n.read_at.is_none()).count();

    rsx! {
        {header(app, "Notifications".to_string())}

        div { class: "screen", "data-ptr": "notifications",
            if list.is_empty() {
                div { class: "notif-empty",
                    div { class: "notif-empty-mark", Icon { name: "bell".to_string(), size: 28 } }
                    h2 { "You are all caught up" }
                    p { "Payment receipts, refunds and offers will land here the moment they happen." }
                }
            } else {
                div { class: "notif-intro",
                    h2 { "Inbox" }
                    span {
                        if new_count > 0 {
                            "{new_count} new · {list.len()} total"
                        } else {
                            "{list.len()} updates"
                        }
                    }
                }
                div { class: "notif-list",
                    for item in &list {
                        {
                            let unread = item.read_at.is_none();
                            let (icon, tone) = match item.action_type.as_str() {
                                "wallet" => ("wallet", "wallet"),
                                "orders" => ("receipt", "orders"),
                                "support" => ("headset", "support"),
                                _ => ("bell", ""),
                            };
                            let action = item.action_type.clone();
                            let value = item.action_value.clone().unwrap_or_default();
                            rsx! {
                                button {
                                    class: if unread { "notif-card unread" } else { "notif-card" },
                                    onclick: move |_| {
                                        match action.as_str() {
                                            "wallet" => app.nav(Screen::Wallet),
                                            "orders" => app.nav(Screen::Orders),
                                            "support" => app.nav(Screen::Support),
                                            "url" if !value.is_empty() => {
                                                let literal = serde_json::to_string(&value).unwrap_or_default();
                                                document::eval(&format!("try{{window.open({literal}, '_blank');}}catch(_){{}}"));
                                            }
                                            _ => {}
                                        }
                                    },
                                    div { class: "notif-icon {tone}",
                                        Icon { name: icon.to_string(), size: 18 }
                                    }
                                    div { style: "flex:1;min-width:0;",
                                        div { class: "t",
                                            span { "{brand_copy(&item.title)}" }
                                            if unread {
                                                span { class: "unread-dot" }
                                            }
                                        }
                                        div { class: "b", "{brand_copy(&item.body)}" }
                                        div { class: "f",
                                            span { class: "small muted", "{human_time(item.created_at.as_deref())}" }
                                            span { class: "go", Icon { name: "arrow-right".to_string(), size: 13 } }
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
                    app.toast_msg("Notifications refreshed");
                });
            }
        }
    }
}
