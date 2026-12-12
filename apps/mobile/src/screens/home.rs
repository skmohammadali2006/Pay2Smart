use dioxus::document;
use dioxus::prelude::*;

use crate::app::{App, Screen, group_categories, icon_for};
use crate::ui::*;

#[component]
pub fn HomePage() -> Element {
    let app = use_context::<App>();
    let mut query = use_signal(String::new);
    let mut refreshing = use_signal(|| false);

    let user = app.user();
    let categories = app.categories.read().clone();
    let banners = app.banners.read().clone();
    let settings = app.settings.read().clone();
    let unread = app.unread();
    let balance = app.wallet();

    use_hook(move || {
        if app.categories.read().is_empty() {
            spawn(async move {
                app.refresh_home_data().await;
            });
        }
    });

    let search = query().trim().to_lowercase();
    let filtered: Vec<_> = categories
        .iter()
        .filter(|c| {
            search.is_empty()
                || c.name.to_lowercase().contains(&search)
                || c.tagline.to_lowercase().contains(&search)
        })
        .cloned()
        .collect();
    let groups = group_categories(&filtered);
    let first_name = user
        .as_ref()
        .map(|u| u.first_name())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "there".to_string());
    let initials: String = user
        .as_ref()
        .map(|u| {
            u.full_name
                .split_whitespace()
                .take(2)
                .filter_map(|part| part.chars().next())
                .collect::<String>()
                .to_uppercase()
        })
        .filter(|s: &String| !s.is_empty())
        .unwrap_or_else(|| "RP".to_string());
    let app_name = if settings.app_name.trim().is_empty() {
        "RechargePay".to_string()
    } else {
        settings.app_name.clone()
    };
    let maintenance_message = if settings.maintenance_message.trim().is_empty() {
        "Payments are paused for maintenance. You can still browse services.".to_string()
    } else {
        settings.maintenance_message.clone()
    };

    rsx! {
        div { class: "topbar",
            BrandMark {}
            div { class: "grow",
                h1 { "Hi, {first_name}" }
                p { "{app_name} · every bill, one wallet" }
            }
            button {
                class: "icon-btn",
                onclick: move |_| app.nav(Screen::Notifications),
                style: "position: relative;",
                Icon { name: "bell".to_string(), size: 19 }
                if unread > 0 {
                    span {
                        style: "position:absolute;top:7px;right:7px;width:7px;height:7px;border-radius:50%;background:#E11D48;border:1.5px solid #fff;",
                    }
                }
            }
            button {
                class: "avatar",
                style: "width:40px;height:40px;border-radius:13px;font-size:13px;",
                onclick: move |_| app.reset(Screen::Profile),
                "{initials}"
            }
        }

        div { class: "screen",
            if settings.maintenance_mode {
                div { class: "alert warn",
                    Icon { name: "warning".to_string(), size: 16 }
                    span { "{maintenance_message}" }
                }
            }

            div { class: "hero",
                div { class: "eyebrow", "Wallet balance" }
                div { class: "hero-row",
                    div {
                        div { class: "balance", "{inr(balance)}" }
                        p { class: "hero-sub", "Pay instantly · instant refunds" }
                    }
                    span { class: "hero-chip",
                        Icon { name: "shield".to_string(), size: 13 }
                        "Secured"
                    }
                }
                div { class: "btn-row mt-4",
                    button {
                        class: "btn emerald sm",
                        style: "flex:1;min-height:42px;",
                        onclick: move |_| app.nav(Screen::Wallet),
                        Icon { name: "plus".to_string(), size: 16 }
                        "Add money"
                    }
                    button {
                        class: "btn sm",
                        style: "flex:1;min-height:42px;background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.2);color:#fff;",
                        onclick: move |_| app.reset(Screen::Orders),
                        Icon { name: "receipt".to_string(), size: 16 }
                        "History"
                    }
                }
            }

            if !settings.announcement.trim().is_empty() {
                div { class: "announce",
                    Icon { name: "sparkles".to_string(), size: 16 }
                    span { "{settings.announcement}" }
                }
            }

            if !banners.is_empty() {
                div { class: "section-head",
                    h2 { "Offers for you" }
                    span { class: "hint", "Updated by RechargePay" }
                }
                div {
                    style: "display:flex;flex-direction:column;gap:10px;",
                    for banner in banners {
                        {
                            let action_type = banner.action_type.clone();
                            let action_value = banner.action_value.clone().unwrap_or_default();
                            let image = banner.image_url.clone();
                            rsx! {
                                button {
                                    class: "banner",
                                    style: "text-align:left;border:0;width:100%;cursor:pointer;",
                                    onclick: move |_| {
                                        match action_type.as_str() {
                                            "category" => app.nav(Screen::Service { category_id: action_value.clone() }),
                                            "wallet" => app.nav(Screen::Wallet),
                                            "url" if !action_value.is_empty() => {
                                                document::eval(&format!("try{{window.open({}, '_blank');}}catch(_){{}}", serde_json::to_string(&action_value).unwrap_or_else(|_| "\"\"".into())));
                                            }
                                            _ => {}
                                        }
                                    },
                                    if let Some(_image) = image {
                                        div {
                                            class: "t",
                                            Icon { name: "sparkles".to_string(), size: 14 }
                                            " {banner.title}"
                                        }
                                    } else {
                                        div { class: "t", "{banner.title}" }
                                    }
                                    div { class: "s", "{banner.subtitle}" }
                                }
                            }
                        }
                    }
                }
            }

            div { class: "section-head",
                h2 { "All services" }
                button {
                    class: "link",
                    disabled: refreshing(),
                    onclick: move |_| {
                        if refreshing() { return; }
                        refreshing.set(true);
                        spawn(async move {
                            app.refresh_home_data().await;
                            refreshing.set(false);
                            app.toast_msg("Services refreshed");
                        });
                    },
                    Icon { name: "refresh".to_string(), size: 12 }
                    if refreshing() { "Refreshing…" } else { "Refresh" }
                }
            }

            div { class: "field", style: "margin-bottom:16px;",
                div { style: "position:relative;",
                    span {
                        style: "position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#94A3B8;",
                        Icon { name: "search".to_string(), size: 17 }
                    }
                    input {
                        class: "input",
                        style: "padding-left:42px;font-weight:600;",
                        placeholder: "Search mobile, electricity, FASTag…",
                        value: "{query}",
                        oninput: move |e| query.set(e.value()),
                    }
                }
            }

            if categories.is_empty() {
                div { class: "card pad",
                    div { class: "loading",
                        div { class: "spinner" }
                        span { "Loading services…" }
                    }
                }
            } else if filtered.is_empty() {
                EmptyState {
                    icon: "search".to_string(),
                    title: "No service found".to_string(),
                    text: "Try a different word, like \"water\" or \"DTH\".".to_string(),
                }
            } else if !search.is_empty() {
                div { class: "grid-services",
                    for category in &filtered {
                        {service_tile(app, category)}
                    }
                }
            } else {
                for (group_name, list) in groups {
                    div { class: "section-head",
                        h2 { "{group_name}" }
                    }
                    div { class: "grid-services",
                        for category in &list {
                            {service_tile(app, category)}
                        }
                    }
                }
            }

            div { class: "notice-card mt-4",
                div { style: "display:flex;gap:8px;align-items:flex-start;",
                    Icon { name: "info".to_string(), size: 15 }
                    span {
                        "Wallet payments only. Failed bills are refunded to your wallet automatically. Need help? Reach support on WhatsApp from the Support tab."
                    }
                }
            }
        }
    }
}

fn service_tile(app: App, category: &crate::models::Category) -> Element {
    let id = category.id.clone();
    let icon = icon_for(&category.icon);
    let badge = category.badge.clone();
    rsx! {
        button {
            class: "service",
            onclick: move |_| app.nav(Screen::Service { category_id: id.clone() }),
            div {
                class: if category.commission_bps > 0 { "bubble tint" } else { "bubble" },
                Icon { name: icon.to_string(), size: 22 }
                if let Some(text) = badge {
                    span { class: "badge-dot", "{text}" }
                }
            }
            span { class: "label", "{category.name}" }
        }
    }
}
