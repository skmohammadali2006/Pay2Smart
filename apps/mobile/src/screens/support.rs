use dioxus::document;
use dioxus::prelude::*;

use crate::app::{App, Screen};
use crate::models::Message;
use crate::ui::*;

#[component]
pub fn SupportPage() -> Element {
    let app = use_context::<App>();
    let settings = app.settings.read().clone();
    let api = app.client();
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);
    let mut subject = use_signal(String::new);
    let mut message = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);
    let mut composing = use_signal(|| false);

    let api_tickets = api.clone();
    let tickets = use_resource(move || {
        let api = api_tickets.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.support_tickets().await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    let list = tickets.read().clone().unwrap_or_default();
    let whatsapp = settings.whatsapp_link();
    let whatsapp_for_click = whatsapp.clone();
    let phone = settings.support_phone.clone();
    let email = settings.support_email.clone();

    rsx! {
        div { class: "topbar",
            div { class: "grow",
                h1 { "Support" }
            }
        }

        div { class: "screen", "data-ptr": "support",
            div {
                class: "card pad",
                div { style: "display:flex;align-items:center;gap:12px;",
                    div { class: "support-icon",
                        Icon { name: "whatsapp".to_string(), size: 23 }
                    }
                    div { class: "list-body",
                        div { class: "list-title", "Chat on WhatsApp" }
                        div { class: "list-sub", "For payment issues. Our team replies within minutes during working hours." }
                    }
                }
                button {
                    class: "btn mt-3",
                    disabled: whatsapp.is_empty(),
                    onclick: move |_| {
                        let link = whatsapp_for_click.clone();
                        let literal = serde_json::to_string(&link).unwrap_or_default();
                        document::eval(&format!("try{{window.open({literal}, '_blank');}}catch(_){{}}"));
                    },
                    Icon { name: "whatsapp".to_string(), size: 18 }
                    "Open WhatsApp support"
                }
                if !phone.trim().is_empty() || !email.trim().is_empty() {
                    div { class: "hint",
                        if !phone.trim().is_empty() { "Call {phone} · " }
                        if !email.trim().is_empty() { "{email}" }
                    }
                }
            }

            div { class: "section-head",
                h2 { "Tickets" }
                button {
                    class: "link",
                    onclick: move |_| composing.set(!composing()),
                    Icon { name: "plus".to_string(), size: 13 }
                    if composing() { "Close" } else { "New ticket" }
                }
            }

            if composing() {
                div { class: "card pad",
                    label { class: "field",
                        span { class: "label", "Subject" }
                        input {
                            class: "input",
                            maxlength: "100",
                            placeholder: "e.g. Electricity payment failed",
                            value: "{subject}",
                            oninput: move |e| {
                                subject.set(e.value());
                                error.set(None);
                            },
                        }
                    }
                    label { class: "field",
                        span { class: "label", "Describe the issue" }
                        textarea {
                            class: "textarea",
                            maxlength: "2000",
                            placeholder: "Include the order number, amount and what you expected.",
                            value: "{message}",
                            oninput: move |e| {
                                message.set(e.value());
                                error.set(None);
                            },
                        }
                    }
                    if let Some(text) = error() {
                        div { class: "alert error",
                            Icon { name: "warning".to_string(), size: 16 }
                            span { "{text}" }
                        }
                    }
                    button {
                        class: "btn primary",
                        disabled: busy() || subject().trim().len() < 3 || message().trim().len() < 3,
                        onclick: move |_| {
                            if busy() { return; }
                            let Some(api) = app.client() else { return };
                            let subject_value = subject().trim().to_string();
                            let message_value = message().trim().to_string();
                            busy.set(true);
                            error.set(None);
                            spawn(async move {
                                match api.support_create(&subject_value, &message_value).await {
                                    Ok(ticket) => {
                                        subject.set(String::new());
                                        message.set(String::new());
                                        composing.set(false);
                                        busy.set(false);
                                        app.nav(Screen::Ticket {
                                            id: ticket.id.clone(),
                                            subject: ticket.subject.clone(),
                                        });
                                    }
                                    Err(err) => {
                                        error.set(Some(err.message));
                                        busy.set(false);
                                    }
                                }
                            });
                        },
                        if busy() { "Sending…" } else { "Create ticket" }
                        Icon { name: "send".to_string(), size: 16 }
                    }
                }
            }

            if list.is_empty() {
                div { class: "card pad text-center",
                    div { class: "empty", style: "padding:18px 6px;",
                        div { class: "icon-wrap", Icon { name: "ticket".to_string(), size: 22 } }
                        h3 { "No tickets yet" }
                        p { "Start a ticket if WhatsApp is not convenient. You will get replies right here." }
                    }
                }
            } else {
                div { class: "card", style: "padding:4px 14px;",
                    div { class: "list",
                        for ticket in &list {
                            {
                                let id = ticket.id.clone();
                                let subject = ticket.subject.clone();
                                rsx! {
                                    button {
                                        class: "list-item",
                                        onclick: move |_| app.nav(Screen::Ticket { id: id.clone(), subject: subject.clone() }),
                                        div { class: "list-icon", Icon { name: "ticket".to_string(), size: 18 } }
                                        div { class: "list-body",
                                            div { class: "list-title", "{ticket.subject}" }
                                            div { class: "list-sub",
                                                "#{ticket.ticket_no} · {human_time(ticket.last_message_at.as_deref().or(ticket.created_at.as_deref()))}"
                                            }
                                        }
                                        StatusPill { status: ticket.status.clone() }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            div { class: "section-head", h2 { "Common questions" } }
            div { class: "card pad",
                div { class: "list",
                    div { class: "list-item", style: "cursor:default;",
                        div { class: "list-icon emerald", Icon { name: "clock".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "How long does a recharge take?" }
                            div { class: "list-sub", "Most mobile recharges complete in seconds. If a biller declines, the money is refunded to your wallet automatically." }
                        }
                    }
                    div { class: "list-item", style: "cursor:default;",
                        div { class: "list-icon amber", Icon { name: "wallet".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "My wallet top-up is pending" }
                            div { class: "list-sub", "If you paid by UPI, submit the 12-digit UTR in Wallet. Our team verifies and credits it." }
                        }
                    }
                    div { class: "list-item", style: "cursor:default;",
                        div { class: "list-icon", Icon { name: "lock".to_string(), size: 18 } }
                        div { class: "list-body",
                            div { class: "list-title", "I forgot my TPIN" }
                            div { class: "list-sub", "Open Profile → Payment TPIN to change your payment PIN. If you cannot remember it, contact support." }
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
                    app.toast_msg("Support refreshed");
                });
            }
        }
    }
}

#[component]
pub fn TicketPage(id: String, subject: String) -> Element {
    let app = use_context::<App>();
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);
    let mut reply = use_signal(String::new);
    let mut busy = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);
    let mut closed = use_signal(|| false);

    let api = app.client();
    let api_messages = api.clone();
    let ticket_for_load = id.clone();
    let ticket_for_reply = id.clone();
    let ticket_for_close = id.clone();
    let messages = use_resource(move || {
        let api = api_messages.clone();
        let ticket = ticket_for_load.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.support_messages(&ticket).await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    let list: Vec<Message> = messages.read().clone().unwrap_or_default();

    rsx! {
        {header(app, subject.clone())}

        div { class: "screen chat-screen", "data-ptr": "ticket",
            div { class: "chat-thread", "data-chat-thread": "1",
                if list.is_empty() {
                    div { class: "chat-empty",
                        div { class: "loading",
                            div { class: "spinner" }
                            span { "Loading conversation…" }
                        }
                    }
                } else {
                    for item in &list {
                        {
                            let mine = item.sender == "user";
                            rsx! {
                                div { class: if mine { "chat-row mine" } else { "chat-row theirs" },
                                    div { class: "chat-bubble", "{item.body}" }
                                    div { class: "chat-meta",
                                        "{human_time(item.created_at.as_deref())}"
                                        if item.sender == "staff" { " · Support" }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if let Some(text) = error() {
                div { class: "alert error",
                    Icon { name: "warning".to_string(), size: 16 }
                    span { "{text}" }
                }
            }

            if closed() {
                div { class: "alert info",
                    Icon { name: "check".to_string(), size: 16 }
                    span { "This ticket is closed. Create a new ticket if you need more help." }
                }
            } else {
                div { class: "chat-composer",
                    textarea {
                        class: "textarea",
                        maxlength: "2000",
                        rows: "1",
                        placeholder: "Write a reply…",
                        value: "{reply}",
                        oninput: move |e| reply.set(e.value()),
                    }
                    button {
                        class: "btn emerald chat-send",
                        aria_label: "Send reply",
                        disabled: busy() || reply().trim().is_empty(),
                        onclick: move |_| {
                            if busy() { return; }
                            let Some(api) = app.client() else { return };
                            let body = reply().trim().to_string();
                            let ticket = ticket_for_reply.clone();
                            busy.set(true);
                            error.set(None);
                            spawn(async move {
                                match api.support_reply(&ticket, &body).await {
                                    Ok(()) => {
                                        reply.set(String::new());
                                        generation += 1;
                                    }
                                    Err(err) => error.set(Some(err.message)),
                                }
                                busy.set(false);
                            });
                        },
                        Icon { name: "send".to_string(), size: 18 }
                    }
                }
                button {
                    class: "btn ghost chat-close",
                    disabled: busy(),
                    onclick: move |_| {
                        let Some(api) = app.client() else { return };
                        let ticket = ticket_for_close.clone();
                        busy.set(true);
                        spawn(async move {
                            match api.support_close(&ticket).await {
                                Ok(()) => closed.set(true),
                                Err(err) => error.set(Some(err.message)),
                            }
                            busy.set(false);
                        });
                    },
                    "Close this ticket"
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
                    app.toast_msg("Conversation refreshed");
                });
            }
        }
    }
}
