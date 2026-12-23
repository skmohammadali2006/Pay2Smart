use dioxus::prelude::*;

use crate::app::App;
use crate::models::brand_copy;
use crate::ui::*;

#[component]
pub fn LegalPage(slug: String, title: String) -> Element {
    let app = use_context::<App>();
    let api = app.client();
    let key = slug.clone();
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);
    let page = use_resource(move || {
        let api = api.clone();
        let slug = key.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.content_page(&slug).await.ok().flatten(),
                None => None,
            }
        }
    });

    let loaded = page.read().clone().flatten();
    let body = loaded
        .as_ref()
        .map(|p| brand_copy(&p.body))
        .unwrap_or_default();
    let paragraphs: Vec<String> = body
        .split("\n\n")
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .collect();

    rsx! {
        {header(app, title)}
        div { class: "screen", "data-ptr": "legal",

            if paragraphs.is_empty() {
                div { class: "card pad mt-3",
                    div { class: "loading",
                        div { class: "spinner" }
                        span { "Loading…" }
                    }
                }
            } else {
                div { class: "legal-card",
                    for (index, paragraph) in paragraphs.iter().enumerate() {
                        p {
                            class: if index == 0 { "legal-lead" } else { "legal-p" },
                            "{paragraph}"
                        }
                    }
                }
            }

            div { class: "legal-foot",
                Icon { name: "headset".to_string(), size: 15 }
                span { "Questions? Reach us on WhatsApp from the Support tab." }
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
                    app.toast_msg("Page refreshed");
                });
            }
        }
    }
}
