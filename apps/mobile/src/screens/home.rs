use dioxus::document;
use dioxus::prelude::*;

use crate::app::{App, Screen, group_categories, icon_for};
use crate::models::brand_copy;
use crate::ui::*;

/// Auto-advancing offer carousel. Native scroll-snap handles the swipe; this
/// script only advances the rail, syncs the dots and pauses after a touch.
const OFFERS_SCRIPT: &str = r#"
(function () {
  var tries = 0;
  function start() {
    var rail = document.querySelector('[data-offers-rail]');
    if (!rail) {
      if (tries++ < 60) requestAnimationFrame(start);
      return;
    }
    var slides = rail.querySelectorAll('.offer-slide');
    var count = slides.length;
    if (count < 1) return;
    if (rail._offerTimer) { clearInterval(rail._offerTimer); rail._offerTimer = null; }

    var dots = document.querySelectorAll('[data-offers-dot]');
    var dotsWrap = document.querySelector('[data-offers-dots]');
    var index = 0;
    var resumeAt = 0;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function paint() {
      for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('active', i === index);
    }
    function go(next) {
      index = ((next % count) + count) % count;
      var left = index * rail.clientWidth;
      try {
        rail.scrollTo({ left: left, behavior: reduce ? 'auto' : 'smooth' });
      } catch (_) {
        rail.scrollLeft = left;
      }
      paint();
    }

    paint();
    rail.onscroll = function () {
      var i = Math.round(rail.scrollLeft / Math.max(1, rail.clientWidth));
      if (i < 0) i = 0;
      if (i > count - 1) i = count - 1;
      if (i !== index) { index = i; paint(); }
    };
    rail.onpointerdown = function () { resumeAt = Date.now() + 9000; };
    rail.onpointerup = function () { resumeAt = Date.now() + 9000; };
    if (dotsWrap) {
      dotsWrap.onclick = function (event) {
        var dot = event.target.closest('[data-offers-dot]');
        if (!dot) return;
        event.preventDefault();
        event.stopPropagation();
        var i = parseInt(dot.getAttribute('data-offers-dot'), 10);
        if (isNaN(i)) return;
        resumeAt = Date.now() + 9000;
        go(i);
      };
    }
    if (!reduce && count > 1) {
      rail._offerTimer = setInterval(function () {
        if (!rail.isConnected) {
          clearInterval(rail._offerTimer);
          rail._offerTimer = null;
          return;
        }
        if (Date.now() < resumeAt) return;
        go(index + 1);
      }, 5200);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
"#;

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

    use_effect(move || {
        if app.banners.read().is_empty() {
            return;
        }
        let _ = document::eval(OFFERS_SCRIPT);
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

    let maintenance_message = if settings.maintenance_message.trim().is_empty() {
        "Payments are paused for maintenance. You can still browse services.".to_string()
    } else {
        brand_copy(&settings.maintenance_message)
    };
    let announcement = brand_copy(&settings.announcement);

    rsx! {
        div { class: "topbar",
            BrandMark {}
            div { class: "grow",
                h1 { "Hi, {first_name}" }
            }
            button {
                class: if unread > 0 { "notif-btn has-unread" } else { "notif-btn" },
                onclick: move |_| app.nav(Screen::Notifications),
                aria_label: if unread > 0 { format!("Notifications, {unread} unread") } else { "Notifications".to_string() },
                Icon { name: "bell".to_string(), size: 19 }
                if unread > 0 {
                    span { class: "notif-count",
                        if unread > 9 { "9+" } else { "{unread}" }
                    }
                }
            }
        }

        div { class: "screen", "data-ptr": "home",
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
                        p { class: "hero-sub", "For recharges, bills and top-ups." }
                    }
                }
                div { class: "btn-row mt-4",
                    button {
                        class: "btn on-dark",
                        onclick: move |_| app.nav(Screen::Wallet),
                        Icon { name: "plus".to_string(), size: 17 }
                        "Add money"
                    }
                    button {
                        class: "btn on-dark ghost",
                        onclick: move |_| app.reset(Screen::Orders),
                        Icon { name: "receipt".to_string(), size: 17 }
                        "History"
                    }
                }
            }

            if !announcement.trim().is_empty() {
                div { class: "announce",
                    Icon { name: "info".to_string(), size: 16 }
                    span { "{announcement}" }
                }
            }

            if !banners.is_empty() {
                div { class: "section-head",
                    h2 { "Offers for you" }
                }
                div { class: "offers",
                    div { class: "offers-rail", "data-offers-rail": "1",
                        for banner in banners.iter().cloned() {
                            {
                                let action_type = banner.action_type.clone();
                                let action_value = banner.action_value.clone().unwrap_or_default();
                                let image = banner
                                    .image_url
                                    .clone()
                                    .filter(|url| !url.trim().is_empty());
                                let has_image = image.is_some();
                                let style = banner.style_vars();
                                let eyebrow = banner.eyebrow_label();
                                let title = brand_copy(&banner.title);
                                let subtitle = brand_copy(&banner.subtitle);
                                let coming_soon = banner.is_coming_soon;
                                rsx! {
                                    button {
                                        class: "offer-slide",
                                        disabled: coming_soon,
                                        onclick: move |_| {
                                            if coming_soon { return; }
                                            match action_type.as_str() {
                                                "category" => app.nav(Screen::Service { category_id: action_value.clone() }),
                                                "wallet" => app.nav(Screen::Wallet),
                                                "url" if !action_value.is_empty() => {
                                                    document::eval(&format!("try{{window.open({}, '_blank');}}catch(_){{}}", serde_json::to_string(&action_value).unwrap_or_else(|_| "\"\"".into())));
                                                }
                                                _ => {}
                                            }
                                        },
                                        div {
                                            class: if has_image { "offer-card has-image" } else { "offer-card" },
                                            style: "{style}",
                                            if let Some(image) = image {
                                                img {
                                                    class: "offer-image",
                                                    src: "{image}",
                                                    alt: "",
                                                    loading: "lazy",
                                                }
                                                div { class: "offer-scrim" }
                                            }
                                            div { class: "offer-top",
                                                span { class: "offer-eyebrow", "{eyebrow}" }
                                                if coming_soon {
                                                    span { class: "offer-eyebrow", "Coming soon" }
                                                } else {
                                                    span { class: "offer-go",
                                                        Icon { name: "arrow-right".to_string(), size: 15 }
                                                    }
                                                }
                                            }
                                            div { class: "offer-copy",
                                                div { class: "offer-title", "{title}" }
                                                if !subtitle.trim().is_empty() {
                                                    div { class: "offer-sub", "{subtitle}" }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if banners.len() > 1 {
                        div { class: "offers-dots", "data-offers-dots": "1",
                            for index in 0..banners.len() {
                                button {
                                    class: if index == 0 { "offers-dot active" } else { "offers-dot" },
                                    "data-offers-dot": "{index}",
                                    aria_label: "Show offer {index + 1}",
                                }
                            }
                        }
                    }
                }
            }

            div { class: "section-head",
                h2 { "All services" }
                button {
                    class: if refreshing() { "link busy" } else { "link" },
                    disabled: refreshing(),
                    onclick: move |_| {
                        if refreshing() { return; }
                        refreshing.set(true);
                        spawn(async move {
                            app.refresh_home_data().await;
                            refreshing.set(false);
                            app.toast_msg("Everything is up to date");
                        });
                    },
                    Icon { name: "refresh".to_string(), size: 12 }
                    if refreshing() { "Refreshing…" } else { "Refresh" }
                }
            }

            div { class: "field", style: "margin-bottom:16px;",
                div { style: "position:relative;",
                    span { class: "input-leading",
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

        PullToRefresh {
            on_refresh: move |_| {
                if refreshing() { return; }
                refreshing.set(true);
                spawn(async move {
                    app.refresh_home_data().await;
                    refreshing.set(false);
                    app.toast_msg("Everything is up to date");
                });
            }
        }
    }
}

fn service_tile(app: App, category: &crate::models::Category) -> Element {
    let id = category.id.clone();
    let icon = icon_for(&category.icon);
    let badge = category.badge.clone();
    let coming_soon = category.is_coming_soon;
    let badge_class = match category.id.as_str() {
        "credit_card" => "badge-dot hot",
        "metro" => "badge-dot fresh",
        _ => "badge-dot",
    };
    rsx! {
        button {
            class: "service",
            disabled: coming_soon,
            onclick: move |_| { if !coming_soon { app.nav(Screen::Service { category_id: id.clone() }); } },
            div {
                class: "bubble tint",
                Icon { name: icon.to_string(), size: 22 }
                if coming_soon {
                    span { class: "badge-dot fresh", "Coming soon" }
                } else if let Some(text) = badge {
                    span { class: badge_class, "{text}" }
                }
            }
            span { class: "label", "{category.name}" }
        }
    }
}
