use dioxus::document;
use dioxus::prelude::*;

use crate::app::{App, Screen};
use crate::ui::*;

#[component]
pub fn NotificationsPage() -> Element {
    let mut app = use_context::<App>();
    let api = app.client();
    let mut generation = use_signal(|| 0u64);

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

    rsx! {
        {header(app, "Notifications".to_string(), "Payment updates, offers and announcements".to_string())}

        div { class: "screen",
            if list.is_empty() {
                EmptyState {
                    icon: "bell".to_string(),
                    title: "You are all caught up".to_string(),
                    text: "Payment receipts, refunds and offers from RechargePay will appear here.".to_string(),
                }
            } else {
                div { style: "display:flex;flex-direction:column;gap:10px;margin-top:8px;",
                    for item in &list {
                        {
                            let unread = item.read_at.is_none();
                            let (icon, tone) = match item.action_type.as_str() {
                                "wallet" => ("wallet", "emerald"),
                                "orders" => ("receipt", ""),
                                "support" => ("headset", "amber"),
                                _ => ("bell", ""),
                            };
                            let action = item.action_type.clone();
                            let value = item.action_value.clone().unwrap_or_default();
                            rsx! {
                                button {
                                    class: "card pad",
                                    style: "text-align:left;width:100%;border:1px solid var(--line);",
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
                                    div { style: "display:flex;gap:12px;align-items:flex-start;",
                                        div { class: "list-icon {tone}",
                                            Icon { name: icon.to_string(), size: 18 }
                                        }
                                        div { class: "list-body",
                                            div { style: "display:flex;align-items:center;gap:6px;",
                                                div { class: "list-title", "{item.title}" }
                                                if unread {
                                                    span {
                                                        style: "width:6px;height:6px;border-radius:50%;background:#0E9F6E;display:inline-block;",
                                                    }
                                                }
                                            }
                                            div { class: "list-sub", style: "font-size:11.5px;", "{item.body}" }
                                            div { class: "small muted mt-2", "{human_time(item.created_at.as_deref())}" }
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
