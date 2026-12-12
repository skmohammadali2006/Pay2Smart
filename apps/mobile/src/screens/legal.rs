use dioxus::prelude::*;

use crate::app::App;
use crate::ui::*;

#[component]
pub fn LegalPage(slug: String, title: String) -> Element {
    let app = use_context::<App>();
    let api = app.client();
    let key = slug.clone();
    let page = use_resource(move || {
        let api = api.clone();
        let slug = key.clone();
        async move {
            match api {
                Some(api) => api.content_page(&slug).await.ok().flatten(),
                None => None,
            }
        }
    });

    let loaded = page.read().clone().flatten();
    let body = loaded.as_ref().map(|p| p.body.clone()).unwrap_or_default();
    let headings = loaded
        .as_ref()
        .map(|p| p.title.clone())
        .unwrap_or_else(|| title.clone());
    let paragraphs: Vec<String> = body
        .split("\n\n")
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .collect();

    rsx! {
        {header(app, title, "RechargePay".to_string())}
        div { class: "screen",
            div { class: "legal-hero",
                div { class: "legal-badge",
                    Icon { name: "shield".to_string(), size: 18 }
                }
                div {
                    div { class: "legal-kicker", "RechargePay" }
                    h1 { "{headings}" }
                    p { "Last updated December 2026 · plain language, no surprises." }
                }
            }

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
    }
}
