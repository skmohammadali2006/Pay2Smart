use dioxus::document;
use dioxus::prelude::*;

use crate::app::App;
use crate::media::{PickedImage, pick_image, upload_picked};
use crate::models::{Topup, TopupCreate};
use crate::ui::*;

#[component]
pub fn WalletPage() -> Element {
    let app = use_context::<App>();
    let settings = app.settings.read().clone();
    let balance = app.wallet();

    let mut amount = use_signal(|| "500".to_string());
    let mut pending = use_signal(|| None::<TopupCreate>);
    let mut utr = use_signal(String::new);
    let mut picked = use_signal(|| None::<PickedImage>);
    let mut busy = use_signal(|| false);
    let mut proof_busy = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);
    let mut notice = use_signal(|| None::<String>);
    let mut generation = use_signal(|| 0u64);

    let api = app.client();
    let api_ledger = api.clone();
    let ledger = use_resource(move || {
        let api = api_ledger.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.ledger(40).await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    let api_topups = api.clone();
    let topups = use_resource(move || {
        let api = api_topups.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.topups(12).await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    let entries = ledger.read().clone().unwrap_or_default();
    let recent = topups.read().clone().unwrap_or_default();
    let pending_topups: Vec<Topup> = recent
        .iter()
        .filter(|t| t.status == "pending")
        .cloned()
        .collect();
    let history: Vec<Topup> = recent
        .iter()
        .filter(|t| t.status != "pending")
        .take(4)
        .cloned()
        .collect();
    let pending_value = pending();
    let min_topup = settings.min_topup_paise;
    let max_topup = settings.max_topup_paise;
    let demo = pending_value
        .as_ref()
        .map(|topup| topup.demo_mode)
        .unwrap_or(false);
    let fallback_vpa = "rechargepay@upi".to_string();
    let upi_vpa = pending_value
        .as_ref()
        .map(|p| p.upi_vpa.clone())
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| {
            if settings.upi_vpa.trim().is_empty() {
                fallback_vpa.clone()
            } else {
                settings.upi_vpa.clone()
            }
        });
    let upi_name = pending_value
        .as_ref()
        .map(|p| p.upi_name.clone())
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| settings.upi_name.clone());
    let qr_url = pending_value
        .as_ref()
        .map(|p| p.upi_qr_url.clone())
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| settings.upi_qr_url.clone());
    let instructions = pending_value
        .as_ref()
        .map(|p| p.instructions.clone())
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| settings.upi_instructions.clone());
    let vpa_for_copy = upi_vpa.clone();

    rsx! {
        div { class: "topbar",
            div { class: "grow",
                h1 { "Wallet" }
                p { "Add money with UPI · verified by our team" }
            }
            button {
                class: "icon-btn",
                onclick: move |_| {
                    generation += 1;
                    spawn(async move { app.refresh_home_data().await; });
                },
                Icon { name: "refresh".to_string(), size: 18 }
            }
        }

        div { class: "screen",
            div { class: "wallet-balance-card",
                div { class: "wallet-balance-head",
                    div { class: "wallet-balance-label",
                        div { class: "wallet-balance-icon", Icon { name: "wallet".to_string(), size: 18 } }
                        div {
                            div { class: "wallet-balance-kicker", "WALLET BALANCE" }
                            div { class: "wallet-balance-caption", "Your RechargePay account" }
                        }
                    }
                    div { class: "wallet-status",
                        span { class: "wallet-status-dot" }
                        "ACTIVE"
                    }
                }
                div { class: "wallet-balance-amount", "{inr(balance)}" }
                div { class: "wallet-balance-divider" }
                div { class: "wallet-balance-foot",
                    span {
                        Icon { name: "shield".to_string(), size: 14 }
                        "TPIN protected"
                    }
                    span { "Secure wallet" }
                }
            }

            if let Some(message) = notice() {
                div { class: "alert success mt-3",
                    Icon { name: "check".to_string(), size: 16 }
                    span { "{message}" }
                }
            }
            if let Some(message) = error() {
                div { class: "alert error mt-3",
                    Icon { name: "warning".to_string(), size: 16 }
                    span { "{message}" }
                }
            }

            if let Some(created) = pending_value {
                div { class: "card pad mt-4 pay-card",
                    div { class: "pay-head",
                        div { class: "list-icon amber", Icon { name: "clock".to_string(), size: 20 } }
                        div { class: "list-body",
                            div { class: "list-title", "Complete your top-up" }
                            div { class: "list-sub", "Top-up #{created.topup.topup_no} · {inr(created.topup.amount_paise)}" }
                        }
                        button {
                            class: "btn ghost sm",
                            onclick: move |_| {
                                pending.set(None);
                                utr.set(String::new());
                                picked.set(None);
                                error.set(None);
                            },
                            "Cancel"
                        }
                    }

                    div { class: "pay-amount",
                        span { class: "pay-label", "Pay exactly" }
                        strong { "{inr(created.topup.amount_paise)}" }
                    }

                    div { class: "upi-grid",
                        div { class: "qr-wrap",
                            if !qr_url.trim().is_empty() {
                                img { class: "qr-img", src: "{qr_url}", alt: "UPI QR code" }
                            } else {
                                div { class: "qr-empty",
                                    Icon { name: "qr".to_string(), size: 44 }
                                    span { "QR code is being set up" }
                                }
                            }
                        }
                        div { class: "upi-info",
                            div { class: "hint", "UPI ID" }
                            button {
                                class: "copy-row big",
                                onclick: move |_| {
                                    let value = serde_json::to_string(&vpa_for_copy).unwrap_or_default();
                                    document::eval(&format!("try{{navigator.clipboard.writeText({value});}}catch(_){{}}"));
                                    app.toast_msg("UPI ID copied");
                                },
                                span { class: "mono", "{upi_vpa}" }
                                Icon { name: "copy".to_string(), size: 14 }
                            }
                            div { class: "hint", "Account name" }
                            div { class: "upi-name", "{upi_name}" }
                            button {
                                class: "btn primary mt-3",
                                onclick: move |_| {
                                    let link = pending().map(|p| p.upi_link).unwrap_or_default();
                                    if link.is_empty() { return; }
                                    let literal = serde_json::to_string(&link).unwrap_or_default();
                                    document::eval(&format!("try{{window.location.href={literal};}}catch(_){{}}"));
                                },
                                Icon { name: "external".to_string(), size: 16 }
                                "Open UPI app"
                            }
                        }
                    }

                    div { class: "hint mt-2", "{instructions}" }

                    div { class: "divider" }
                    div { class: "proof-title", "Submit payment proof" }

                    label { class: "field",
                        span { class: "label", "UPI reference / UTR" }
                        input {
                            class: "input",
                            inputmode: "numeric",
                            maxlength: "18",
                            placeholder: "12-digit UTR from your UPI app",
                            value: "{utr}",
                            disabled: proof_busy(),
                            oninput: move |e| {
                                utr.set(e.value().chars().filter(|c| c.is_ascii_digit()).take(18).collect());
                                error.set(None);
                            },
                        }
                        div { class: "hint", "Find it in your UPI app under transaction details." }
                    }

                    button {
                        class: if picked().is_some() { "upload-box has-file" } else { "upload-box" },
                        disabled: proof_busy(),
                        onclick: move |_| {
                            if proof_busy() { return; }
                            error.set(None);
                            spawn(async move {
                                match pick_image().await {
                                    Ok(Some(image)) => picked.set(Some(image)),
                                    Ok(None) => {}
                                    Err(message) => error.set(Some(message)),
                                }
                            });
                        },
                        if let Some(image) = picked() {
                            div { class: "upload-icon done", Icon { name: "check".to_string(), size: 20 } }
                            div { class: "upload-copy",
                                div { class: "upload-title", "Screenshot ready" }
                                div { class: "upload-sub", "{image.name}" }
                            }
                            span { class: "pill", "Change" }
                        } else {
                            div { class: "upload-icon", Icon { name: "image".to_string(), size: 20 } }
                            div { class: "upload-copy",
                                div { class: "upload-title", "Upload payment screenshot" }
                                div { class: "upload-sub", "JPG, PNG or WEBP · under 6 MB" }
                            }
                            Icon { name: "plus".to_string(), size: 17 }
                        }
                    }

                    button {
                        class: "btn emerald mt-3",
                        disabled: proof_busy() || busy() || utr().len() < 8 || picked().is_none(),
                        onclick: move |_| {
                            if proof_busy() { return; }
                            let Some(topup) = pending() else { return; };
                            let Some(image) = picked() else {
                                error.set(Some("Upload a screenshot of the payment.".into()));
                                return;
                            };
                            let reference = utr();
                            if reference.len() < 8 {
                                error.set(Some("Enter the UTR from your UPI app.".into()));
                                return;
                            }
                            let Some(api) = app.client() else { return };
                            proof_busy.set(true);
                            error.set(None);
                            spawn(async move {
                                let signed = match api
                                    .media_sign(&image.name, &image.content_type, "topups")
                                    .await
                                {
                                    Ok(value) => value,
                                    Err(err) => {
                                        error.set(Some(err.message));
                                        proof_busy.set(false);
                                        return;
                                    }
                                };
                                if let Err(message) =
                                    upload_picked(&signed.upload_url, &image.content_type).await
                                {
                                    error.set(Some(message));
                                    proof_busy.set(false);
                                    return;
                                }
                                match api
                                    .topup_proof(&topup.topup.id, &reference, Some(&signed.public_url))
                                    .await
                                {
                                    Ok(()) => {
                                        pending.set(None);
                                        utr.set(String::new());
                                        picked.set(None);
                                        notice.set(Some(
                                            "Payment proof submitted. Your wallet will be credited after verification.".into(),
                                        ));
                                        generation += 1;
                                    }
                                    Err(err) => error.set(Some(err.message)),
                                }
                                proof_busy.set(false);
                            });
                        },
                        if proof_busy() {
                            span { class: "btn-spinner" }
                            "Uploading proof…"
                        } else {
                            Icon { name: "upload".to_string(), size: 17 }
                            "Submit for verification"
                        }
                    }

                    if demo {
                        button {
                            class: "btn outline sm mt-2",
                            disabled: proof_busy() || busy(),
                            onclick: move |_| {
                                let Some(topup) = pending() else { return; };
                                let Some(api) = app.client() else { return; };
                                busy.set(true);
                                error.set(None);
                                spawn(async move {
                                    match api.topup_demo_confirm(&topup.topup.id).await {
                                        Ok(new_balance) => {
                                            app.sync_balance(new_balance);
                                            pending.set(None);
                                            notice.set(Some("Demo wallet credit added.".into()));
                                            generation += 1;
                                        }
                                        Err(err) => error.set(Some(err.message)),
                                    }
                                    busy.set(false);
                                });
                            },
                            "Demo: credit instantly"
                        }
                    }
                }
            } else {
                div { class: "card pad mt-4",
                    div { class: "section-head", style: "margin:0 0 10px;",
                        h2 { "Add money" }
                        span { class: "hint", "{inr(min_topup)}–{inr(max_topup)}" }
                    }
                    div { class: "inline-amount",
                        span { "₹" }
                        input {
                            r#type: "tel",
                            inputmode: "decimal",
                            placeholder: "0",
                            value: "{amount}",
                            oninput: move |e| {
                                amount.set(e.value().chars().filter(|c| c.is_ascii_digit() || *c == '.').take(10).collect());
                                error.set(None);
                            },
                        }
                    }
                    div { class: "amount-quick",
                        for preset in [100i64, 250, 500, 1000, 2000] {
                            button {
                                class: "chip",
                                onclick: move |_| amount.set(preset.to_string()),
                                "₹{preset}"
                            }
                        }
                    }
                    button {
                        class: "btn emerald mt-3",
                        disabled: busy(),
                        onclick: move |_| {
                            let Some(value) = parse_rupees(&amount()) else {
                                error.set(Some("Enter the amount to add.".into()));
                                return;
                            };
                            if value < min_topup {
                                error.set(Some(format!("Minimum top-up is {}.", inr(min_topup))));
                                return;
                            }
                            if value > max_topup {
                                error.set(Some(format!("Maximum top-up is {}.", inr(max_topup))));
                                return;
                            }
                            let Some(api) = app.client() else { return };
                            busy.set(true);
                            error.set(None);
                            spawn(async move {
                                match api.topup_create(value).await {
                                    Ok(created) => {
                                        pending.set(Some(created));
                                        notice.set(None);
                                    }
                                    Err(err) => error.set(Some(err.message)),
                                }
                                busy.set(false);
                            });
                        },
                        if busy() { "Creating top-up…" } else { "Continue to pay" }
                        Icon { name: "arrow-right".to_string(), size: 17 }
                    }
                    div { class: "hint", "You will see a UPI QR and ID. Pay, then upload the UTR and screenshot." }
                }
            }

            div { class: "wallet-process mt-4",
                div { class: "wallet-process-step",
                    span { class: "wallet-process-number", "01" }
                    div { class: "wallet-process-copy",
                        strong { "Pay" }
                        span { "Scan UPI QR" }
                    }
                }
                div { class: "wallet-process-step",
                    span { class: "wallet-process-number", "02" }
                    div { class: "wallet-process-copy",
                        strong { "Share proof" }
                        span { "Add UTR + screenshot" }
                    }
                }
                div { class: "wallet-process-step",
                    span { class: "wallet-process-number", "03" }
                    div { class: "wallet-process-copy",
                        strong { "Get credited" }
                        span { "After verification" }
                    }
                }
            }

            if !pending_topups.is_empty() {
                div { class: "section-head",
                    h2 { "Waiting for verification" }
                    span { class: "hint", "{pending_topups.len()} pending" }
                }
                div { class: "card", style: "padding:4px 14px;",
                    div { class: "list",
                        for topup in &pending_topups {
                            div { class: "list-item",
                                div { class: "list-icon amber", Icon { name: "clock".to_string(), size: 18 } }
                                div { class: "list-body",
                                    div { class: "list-title", "Top-up #{topup.topup_no}" }
                                    div { class: "list-sub",
                                        "{human_time(topup.created_at.as_deref())}"
                                        if topup.utr.is_some() { " · proof submitted" } else { " · awaiting payment proof" }
                                    }
                                    if let Some(note) = topup.note.clone() {
                                        div { class: "list-sub", "{note}" }
                                    }
                                }
                                span { class: "amount", "{inr(topup.amount_paise)}" }
                            }
                        }
                    }
                }
            }

            if !history.is_empty() {
                div { class: "section-head",
                    h2 { "Recent top-ups" }
                    span { class: "hint", "Latest status" }
                }
                div { class: "card", style: "padding:4px 14px;",
                    div { class: "list",
                        for topup in &history {
                            div { class: "list-item",
                                div {
                                    class: if topup.status == "paid" { "list-icon emerald" } else { "list-icon rose" },
                                    Icon {
                                        name: if topup.status == "paid" { "check".to_string() } else { "warning".to_string() },
                                        size: 18
                                    }
                                }
                                div { class: "list-body",
                                    div { class: "list-title", "Top-up #{topup.topup_no}" }
                                    div { class: "list-sub",
                                        "{human_time(topup.created_at.as_deref())}"
                                        if let Some(note) = topup.note.clone() {
                                            " · {note}"
                                        }
                                    }
                                }
                                div { class: "list-right",
                                    div { class: "amount", "{inr(topup.amount_paise)}" }
                                    div { class: "mt-2", StatusPill { status: topup.status.clone() } }
                                }
                            }
                        }
                    }
                }
            }

            div { class: "section-head",
                h2 { "Transactions" }
                span { class: "hint", "Last 40" }
            }
            if entries.is_empty() {
                div { class: "wallet-empty",
                    div { class: "wallet-empty-icon", Icon { name: "receipt".to_string(), size: 18 } }
                    div { class: "wallet-empty-copy",
                        strong { "No transactions yet" }
                        span { "Your wallet activity will appear here." }
                    }
                }
            } else {
                div { class: "card", style: "padding:4px 14px;",
                    div { class: "list",
                        for entry in &entries {
                            {
                                let credit = entry.delta_paise >= 0;
                                let kind = kind_label(&entry.entry_type);
                                let note = entry.note.clone().filter(|n| !n.trim().is_empty());
                                rsx! {
                                    div { class: "list-item",
                                        div {
                                            class: if credit { "list-icon emerald" } else { "list-icon" },
                                            Icon {
                                                name: if credit { "plus".to_string() } else { "receipt".to_string() },
                                                size: 18
                                            }
                                        }
                                        div { class: "list-body",
                                            div { class: "list-title", "{kind}" }
                                            div { class: "list-sub",
                                                "{human_time(Some(entry.created_at.as_str()))}"
                                                if let Some(text) = note {
                                                    " · {text}"
                                                }
                                            }
                                        }
                                        div { class: "list-right",
                                            div { class: if credit { "amount in" } else { "amount out" },
                                                "{inr(entry.delta_paise)}"
                                            }
                                            div { class: "small muted", "Bal {inr(entry.balance_after_paise)}" }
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

fn kind_label(kind: &str) -> &'static str {
    match kind {
        "topup" => "Wallet top-up",
        "recharge" => "Recharge / bill payment",
        "refund" => "Refund",
        "cashback" => "Cashback",
        "referral" => "Referral bonus",
        "adjustment" => "Adjustment",
        "reversal" => "Reversal",
        _ => "Wallet transaction",
    }
}
