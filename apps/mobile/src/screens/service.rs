use dioxus::prelude::*;

use crate::app::{App, Draft, Screen, icon_for};
use crate::models::{Bill, Biller, Category, Operator, Plan};
use crate::ui::*;

const JIO_LOGO: Asset = asset!("/assets/logos/jio.svg");
const AIRTEL_LOGO: Asset = asset!("/assets/logos/airtel.svg");
const VI_LOGO: Asset = asset!("/assets/logos/vi.svg");
const BSNL_LOGO: Asset = asset!("/assets/logos/bsnl.png");
const MTNL_LOGO: Asset = asset!("/assets/logos/mtnl.svg");
const TATA_PLAY_LOGO: Asset = asset!("/assets/logos/tata_play.svg");
const DISH_LOGO: Asset = asset!("/assets/logos/dish.svg");
const SUN_DIRECT_LOGO: Asset = asset!("/assets/logos/sun_direct.svg");
const D2H_LOGO: Asset = asset!("/assets/logos/d2h.svg");

fn operator_logo(code: &str) -> Option<Asset> {
    match code {
        "jio" => Some(JIO_LOGO),
        "airtel" => Some(AIRTEL_LOGO),
        "vi" => Some(VI_LOGO),
        "bsnl" => Some(BSNL_LOGO),
        "mtnl" => Some(MTNL_LOGO),
        "tata_play" => Some(TATA_PLAY_LOGO),
        "airtel_dth" => Some(AIRTEL_LOGO),
        "dish" => Some(DISH_LOGO),
        "sun_direct" => Some(SUN_DIRECT_LOGO),
        "d2h" => Some(D2H_LOGO),
        _ => None,
    }
}

#[component]
pub fn ServicePage(category_id: String) -> Element {
    let app = use_context::<App>();
    let categories = app.categories.read().clone();
    let mut refreshing = use_signal(|| false);
    match categories.iter().find(|c| c.id == category_id) {
        Some(category) if category.is_coming_soon => rsx! {
            div { class: "screen", "data-ptr": "service-soon",
                div { class: "card pad mt-5",
                    div { class: "icon-wrap", Icon { name: "clock".to_string(), size: 24 } }
                    h3 { "Coming soon" }
                    p { "{category.name} is being prepared. You will be able to use this service once it launches." }
                    button {
                        class: "btn outline mt-4",
                        onclick: move |_| app.back(),
                        "Go back"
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
                        app.toast_msg("Service refreshed");
                    });
                }
            }
        },
        Some(category) if category.is_plan() => rsx! {
            PlanService { key: "{category.id}", category: category.clone() }
        },
        Some(category) => rsx! {
            BillerService { key: "{category.id}", category: category.clone() }
        },
        None => rsx! {
            div { class: "screen", "data-ptr": "service-unavailable",
                div { class: "empty mt-5",
                    div { class: "icon-wrap", Icon { name: "warning".to_string(), size: 24 } }
                    h3 { "Service unavailable" }
                    p { "This service is not in the catalogue right now. Go back and pick another one." }
                    button {
                        class: "btn outline mt-4",
                        onclick: move |_| app.back(),
                        "Go back"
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
                        app.toast_msg("Catalogue refreshed");
                    });
                }
            }
        },
    }
}

#[component]
fn PlanService(category: Category) -> Element {
    let app = use_context::<App>();
    let api = app.client();
    let cat_id = category.id.clone();
    let cat_name = category.name.clone();

    let mut account = use_signal(String::new);
    let mut operator = use_signal(|| None::<String>);
    let mut circle = use_signal(String::new);
    let mut custom_amount = use_signal(String::new);
    let mut error = use_signal(|| None::<String>);
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);

    let api_ops = api.clone();
    let cat_ops = cat_id.clone();
    let operators = use_resource(move || {
        let api = api_ops.clone();
        let cat = cat_ops.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.operators(&cat).await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    use_effect(move || {
        let first = operators.read().as_ref().and_then(|list: &Vec<Operator>| {
            list.iter()
                .find(|o| !o.is_coming_soon)
                .map(|o| o.code.clone())
        });
        if operator.read().is_none() {
            if let Some(code) = first {
                operator.set(Some(code));
            }
        }
    });

    let api_circles = api.clone();
    let circles = use_resource(move || {
        let api = api_circles.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.circles().await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    let api_plans = api.clone();
    let plans = use_resource(move || {
        let api = api_plans.clone();
        let _ = generation();
        let current = operator();
        let region = circle();
        async move {
            match (api, current) {
                (Some(api), Some(code)) => {
                    let c = if region.is_empty() {
                        None
                    } else {
                        Some(region.as_str())
                    };
                    api.plans(&code, c).await.unwrap_or_default()
                }
                _ => Vec::new(),
            }
        }
    });

    let operator_list = operators.read().clone().unwrap_or_default();
    let circle_list = circles.read().clone().unwrap_or_default();
    let plans_loading = plans.read().is_none();
    let plan_list = plans.read().clone().unwrap_or_default();
    let selected_operator = operator();
    let selected_circle = circle();
    let account_ready = account().trim().len() >= 3;
    let min_amount = app.settings.read().min_recharge_paise.max(1);
    let max_amount = app.settings.read().max_recharge_paise;
    let parsed_custom = parse_rupees(&custom_amount());
    let selected_op_name = operator_list
        .iter()
        .find(|o| Some(o.code.as_str()) == selected_operator.as_deref())
        .map(|o| o.name.clone())
        .unwrap_or_else(|| cat_name.clone());
    let selected_circle_name = circle_list
        .iter()
        .find(|c| c.code == selected_circle)
        .map(|c| c.name.clone())
        .unwrap_or_default();
    let needs_circle = category.id == "mobile";
    let icon = icon_for(&category.icon);
    let op_step = if needs_circle { "3" } else { "2" };
    let plan_step = if needs_circle { "4" } else { "3" };
    let ready_pill = if account_ready {
        "✓ Ready"
    } else {
        "Required"
    };
    let account_label = category.input_label.clone();
    let account_label_lower = account_label.to_lowercase();
    let draft_cat_id = category.id.clone();
    let draft_cat_name = category.name.clone();
    let draft_cat_icon = category.icon.clone();
    let custom_cat_id = draft_cat_id.clone();
    let custom_cat_name = draft_cat_name.clone();
    let custom_cat_icon = draft_cat_icon.clone();
    let custom_circle = selected_circle.clone();
    let custom_circle_name = selected_circle_name.clone();
    let custom_op_name = selected_op_name.clone();
    let custom_account_label_lower = account_label_lower.clone();

    rsx! {
        {header(app, cat_name.clone())}

        div { class: "screen", "data-ptr": "plan-service",
            div { class: "card pad",
                div { class: "section-head", style: "margin:0 0 10px;",
                    h2 { "1. {account_label}" }
                    span { class: "pill grey", "{ready_pill}" }
                }
                div { style: "display:flex;gap:10px;align-items:center;",
                    div {
                        class: "list-icon emerald",
                        Icon { name: icon.to_string(), size: 20 }
                    }
                    input {
                        class: "input",
                        style: "flex:1;",
                        r#type: if category.input_type == "number" { "tel" } else { "text" },
                        inputmode: if category.input_type == "number" || category.input_type == "mobile" { "numeric" } else { "text" },
                        maxlength: "64",
                        placeholder: "{category.input_hint}",
                        value: "{account}",
                        oninput: move |e| {
                            account.set(e.value().chars().take(64).collect());
                            error.set(None);
                        },
                    }
                }
            }

            if needs_circle && !circle_list.is_empty() {
                div { class: "section-head",
                    h2 { "2. Circle" }
                }
                div { class: "chips",
                    button {
                        class: if selected_circle.is_empty() { "chip active" } else { "chip" },
                        onclick: move |_| circle.set(String::new()),
                        "All India"
                    }
                    for c in &circle_list {
                        {
                            let active = selected_circle == c.code;
                            let code = c.code.clone();
                            let coming_soon = c.is_coming_soon;
                            rsx! {
                                button {
                                    class: if active { "chip active" } else { "chip" },
                                    disabled: coming_soon,
                                    onclick: move |_| { if !coming_soon { circle.set(code.clone()); } },
                                    if coming_soon { "{c.name} · Coming soon" } else { "{c.name}" }
                                }
                            }
                        }
                    }
                }
            }

            div { class: "section-head",
                h2 { "{op_step}. Operator" }
                span { class: "hint", "{operator_list.len()} available" }
            }
            if operator_list.is_empty() {
                div { class: "card pad text-center muted small", "Loading operators…" }
            } else {
                div { class: "operator-row",
                    for op in &operator_list {
                        {
                            let active = selected_operator.as_deref() == Some(op.code.as_str());
                            let code = op.code.clone();
                            let color = if op.color.trim().is_empty() { "#0B1F33".to_string() } else { op.color.clone() };
                            let mark = if op.logo_text.trim().is_empty() {
                                op.short_name.chars().take(2).collect::<String>()
                            } else {
                                op.logo_text.clone()
                            };
                            let logo = operator_logo(&op.code);
                            let alt = op.name.clone();
                            let coming_soon = op.is_coming_soon;
                            rsx! {
                                button {
                                    class: if active { "operator active" } else { "operator" },
                                    disabled: coming_soon,
                                    onclick: move |_| { if !coming_soon { operator.set(Some(code.clone())); } },
                                    if let Some(logo) = logo {
                                        div { class: "mark",
                                            img { src: logo, alt: "{alt}", loading: "lazy" }
                                        }
                                    } else {
                                        div { class: "mark fallback", style: "background:{color};", "{mark}" }
                                    }
                                    span { class: "name", "{op.name}" }
                                    if coming_soon { span { class: "pill grey", "Coming soon" } }
                                }
                            }
                        }
                    }
                }
            }

            div { class: "section-head",
                h2 { "{plan_step}. Pick a plan" }
                span { class: "hint", "Tap to continue" }
            }

            if !account_ready {
                div { class: "alert info",
                    Icon { name: "info".to_string(), size: 16 }
                    span { "Enter the {account_label_lower} above to continue." }
                }
            }

            if plan_list.is_empty() {
                if plans_loading {
                    div { class: "card pad",
                        div { class: "loading",
                            div { class: "spinner" }
                            span { "Loading plans…" }
                        }
                    }
                } else {
                    div { class: "alert info",
                        Icon { name: "info".to_string(), size: 16 }
                        span { "No plans are listed for this operator. Enter a custom amount below." }
                    }
                }
            } else {
                div { class: "plan-list",
                    for plan in &plan_list {
                        {
                            let details = plan_details(plan);
                            let selected = operator();
                            let op_name = operator_list
                                .iter()
                                .find(|o| Some(o.code.as_str()) == selected.as_deref())
                                .map(|o| o.name.clone())
                                .unwrap_or_else(|| cat_name.clone());
                            let circle_name = circle_list
                                .iter()
                                .find(|c| c.code == selected_circle)
                                .map(|c| c.name.clone())
                                .unwrap_or_default();
                            let ready = account_ready;
                            let circle_coming_soon = plan.circle_code.as_deref().and_then(|code| circle_list.iter().find(|circle| circle.code == code)).map(|circle| circle.is_coming_soon).unwrap_or(false);
                            let coming_soon = plan.is_coming_soon || circle_coming_soon;
                            let value = plan.clone();
                            // Each row's handler owns its own copies: the
                            // surrounding rsx iterator closure is FnMut, so it
                            // cannot move shared outer Strings into the click.
                            let draft_cat_id = draft_cat_id.clone();
                            let draft_cat_name = draft_cat_name.clone();
                            let draft_cat_icon = draft_cat_icon.clone();
                            let selected_circle = selected_circle.clone();
                            rsx! {
                                button {
                                    class: "plan",
                                    disabled: !ready || coming_soon,
                                    onclick: move |_| {
                                        if !ready || coming_soon { return; }
                                        let draft = Draft {
                                            category_id: draft_cat_id.clone(),
                                            category_name: draft_cat_name.clone(),
                                            category_icon: draft_cat_icon.clone(),
                                            operator_code: Some(value.operator_code.clone()),
                                            operator_name: op_name.clone(),
                                            biller_id: None,
                                            biller_name: String::new(),
                                            account_ref: account().trim().to_string(),
                                            circle_code: if selected_circle.is_empty() { None } else { Some(selected_circle.clone()) },
                                            circle_name: circle_name.clone(),
                                            plan_id: Some(value.id),
                                            amount_paise: value.amount_paise,
                                            plan_label: format!("{} · {}", details.0, details.1),
                                            coupon: String::new(),
                                        };
                                        app.nav(Screen::Confirm { draft });
                                    },
                                    div {
                                        div { class: "price", "{inr(plan.amount_paise)}" }
                                        div { class: "meta", "{plan.data_label}" }
                                        div { class: "desc", "{plan.validity_label}" }
                                    }
                                    div { class: "right",
                                        if coming_soon {
                                            span { class: "pill grey", "Coming soon" }
                                        } else if plan.is_popular {
                                            span { class: "pill", "Popular" }
                                        }
                                        if !plan.description.trim().is_empty() {
                                            span { class: "small muted", "{plan.description}" }
                                        }
                                        Icon { name: "chevron-right".to_string(), size: 16 }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            div { class: "section-head", style: "margin-top:18px;",
                h2 { "Or enter a custom amount" }
                span { class: "hint", "Min {inr(min_amount)} · Max {inr(max_amount)}" }
            }
            div { class: "card pad",
                div { class: "inline-amount",
                    span { "₹" }
                    input {
                        r#type: "tel",
                        inputmode: "decimal",
                        placeholder: "Enter amount",
                        value: "{custom_amount}",
                        oninput: move |e| {
                            let clean: String = e
                                .value()
                                .chars()
                                .filter(|c| c.is_ascii_digit() || *c == '.')
                                .take(10)
                                .collect();
                            custom_amount.set(clean);
                            error.set(None);
                        },
                    }
                }
                div { class: "amount-quick",
                    for preset in [100i64, 200, 300, 500, 1000] {
                        button {
                            class: "chip",
                            onclick: move |_| {
                                let value = (preset * 100).clamp(min_amount, max_amount.max(min_amount));
                                custom_amount.set(input_rupees(value));
                                error.set(None);
                            },
                            "₹{preset}"
                        }
                    }
                }
                button {
                    class: "btn primary full mt-4",
                    disabled: !account_ready || selected_operator.is_none() || parsed_custom.is_none(),
                    onclick: move |_| {
                        if !account_ready {
                            error.set(Some(format!("Enter the {} above to continue.", custom_account_label_lower.clone())));
                            return;
                        }
                        let Some(code) = operator() else {
                            error.set(Some("Choose an operator first.".into()));
                            return;
                        };
                        let Some(value) = parse_rupees(&custom_amount()) else {
                            error.set(Some("Enter the recharge amount.".into()));
                            return;
                        };
                        if value < min_amount {
                            error.set(Some(format!("Minimum recharge amount is {}.", inr(min_amount))));
                            return;
                        }
                        if value > max_amount {
                            error.set(Some(format!("Maximum recharge amount is {}.", inr(max_amount))));
                            return;
                        }
                        let draft = Draft {
                            category_id: custom_cat_id.clone(),
                            category_name: custom_cat_name.clone(),
                            category_icon: custom_cat_icon.clone(),
                            operator_code: Some(code),
                            operator_name: custom_op_name.clone(),
                            biller_id: None,
                            biller_name: String::new(),
                            account_ref: account().trim().to_string(),
                            circle_code: if custom_circle.is_empty() { None } else { Some(custom_circle.clone()) },
                            circle_name: custom_circle_name.clone(),
                            plan_id: None,
                            amount_paise: value,
                            plan_label: "Custom amount".to_string(),
                            coupon: String::new(),
                        };
                        app.nav(Screen::Confirm { draft });
                    },
                    "Continue"
                    Icon { name: "arrow-right".to_string(), size: 18 }
                }
                div { class: "hint mt-2", "Use this if your plan or top-up amount is not listed above." }
            }

            if let Some(message) = error() {
                div { class: "alert error mt-3",
                    Icon { name: "warning".to_string(), size: 16 }
                    span { "{message}" }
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
                    app.toast_msg("Plans refreshed");
                });
            }
        }
    }
}

fn plan_details(plan: &Plan) -> (String, String) {
    let validity = if plan.validity_label.trim().is_empty() {
        plan.plan_type.clone()
    } else {
        plan.validity_label.clone()
    };
    let data = if plan.data_label.trim().is_empty() {
        plan.description.clone()
    } else {
        plan.data_label.clone()
    };
    (validity, data)
}

#[component]
fn BillerService(category: Category) -> Element {
    let app = use_context::<App>();
    let api = app.client();
    let cat_id = category.id.clone();
    let cat_name = category.name.clone();

    let mut search = use_signal(String::new);
    let mut biller = use_signal(|| None::<Biller>);
    let mut account = use_signal(String::new);
    let mut amount = use_signal(String::new);
    let mut bill = use_signal(|| None::<Bill>);
    let mut fetching = use_signal(|| false);
    let mut error = use_signal(|| None::<String>);
    let mut generation = use_signal(|| 0u64);
    let mut refreshing = use_signal(|| false);

    let api_billers = api.clone();
    let billers = use_resource(move || {
        let api = api_billers.clone();
        let cat = cat_id.clone();
        let _ = generation();
        async move {
            match api {
                Some(api) => api.billers(&cat).await.unwrap_or_default(),
                None => Vec::new(),
            }
        }
    });

    let list = billers.read().clone().unwrap_or_default();
    let needle = search().trim().to_lowercase();
    let filtered: Vec<Biller> = list
        .iter()
        .filter(|b| {
            needle.is_empty()
                || b.name.to_lowercase().contains(&needle)
                || b.short_name.to_lowercase().contains(&needle)
                || b.state.to_lowercase().contains(&needle)
        })
        .cloned()
        .collect();

    let selected = biller();
    let icon = icon_for(&category.icon);
    let draft_cat_id = category.id.clone();
    let draft_cat_name = category.name.clone();
    let draft_cat_icon = category.icon.clone();
    let account_label_lower = category.input_label.to_lowercase();
    let fetch_cat_id = category.id.clone();
    let parsed_amount = parse_rupees(&amount());
    let min_amount = selected
        .as_ref()
        .map(|b| {
            b.min_amount_paise
                .max(app.settings.read().min_recharge_paise)
        })
        .unwrap_or(100);
    let max_amount = selected
        .as_ref()
        .map(|b| {
            if b.max_amount_paise <= 0 {
                app.settings.read().max_recharge_paise
            } else {
                b.max_amount_paise
                    .min(app.settings.read().max_recharge_paise)
            }
        })
        .unwrap_or(app.settings.read().max_recharge_paise);

    rsx! {
        {header(app, cat_name.clone())}

        div { class: "screen", "data-ptr": "biller-service",
            if selected.is_none() {
                div { class: "field",
                    div { style: "position:relative;",
                        span { class: "input-leading",
                            Icon { name: "search".to_string(), size: 17 }
                        }
                        input {
                            class: "input",
                            style: "padding-left:42px;",
                            placeholder: "Search {category.name.to_lowercase()} provider",
                            value: "{search}",
                            oninput: move |e| search.set(e.value()),
                        }
                    }
                }

                if list.is_empty() {
                    div { class: "card pad",
                        div { class: "loading",
                            div { class: "spinner" }
                            span { "Loading providers…" }
                        }
                    }
                } else if filtered.is_empty() {
                    EmptyState {
                        icon: "search".to_string(),
                        title: "No provider found".to_string(),
                        text: "Try the full name of your board or operator.".to_string(),
                    }
                } else {
                    div { class: "card", style: "padding: 4px 14px;",
                        div { class: "list",
                            for item in &filtered {
                                {
                                    let chosen = item.clone();
                                    let mark: String = item.short_name.chars().take(2).collect();
                                    let coming_soon = item.is_coming_soon;
                                    rsx! {
                                        button {
                                            class: "list-item",
                                            disabled: coming_soon,
                                            onclick: move |_| {
                                                if coming_soon { return; }
                                                biller.set(Some(chosen.clone()));
                                                error.set(None);
                                                bill.set(None);
                                            },
                                            div { class: "list-icon", "{mark.to_uppercase()}" }
                                            div { class: "list-body",
                                                div { class: "list-title", "{item.name}" }
                                                div { class: "list-sub",
                                                    if item.state.trim().is_empty() { "Pan India" } else { "{item.state}" }
                                                    if item.supports_fetch { " · Bill fetch available" }
                                                    if coming_soon { " · Coming soon" }
                                                }
                                            }
                                            Icon { name: "chevron-right".to_string(), size: 16 }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                div { class: "card pad",
                    div { style: "display:flex;gap:12px;align-items:center;",
                        div { class: "list-icon emerald", Icon { name: icon.to_string(), size: 20 } }
                        div { class: "list-body",
                            div { class: "list-title", "{selected.as_ref().map(|b| b.name.clone()).unwrap_or_default()}" }
                            div { class: "list-sub", "{category.input_label}" }
                        }
                        button {
                            class: "btn ghost sm",
                            onclick: move |_| {
                                biller.set(None);
                                bill.set(None);
                                amount.set(String::new());
                                error.set(None);
                            },
                            "Change"
                        }
                    }
                }

                label { class: "field mt-4",
                    span { class: "label", "{category.input_label}" }
                    input {
                        class: "input",
                        r#type: if category.input_type == "number" { "tel" } else { "text" },
                        inputmode: if category.input_type == "number" || category.input_type == "mobile" { "numeric" } else { "text" },
                        maxlength: "64",
                        placeholder: "{category.input_hint}",
                        value: "{account}",
                        oninput: move |e| {
                            account.set(e.value().chars().take(64).collect());
                            bill.set(None);
                            error.set(None);
                        },
                    }
                }

                if selected.as_ref().map(|b| b.supports_fetch).unwrap_or(false) {
                    button {
                        class: "btn outline mb-3",
                        disabled: fetching() || account().trim().len() < 3,
                        onclick: move |_| {
                            if fetching() { return; }
                            let Some(biller_id) = biller().map(|b| b.id) else { return };
                            let Some(api) = app.client() else { return };
                            let account_ref = account().trim().to_string();
                            fetching.set(true);
                            error.set(None);
                            let category_id = fetch_cat_id.clone();
                            spawn(async move {
                                match api.fetch_bill(&category_id, &biller_id, &account_ref).await {
                                    Ok(found) => {
                                        amount.set(input_rupees(found.amount_paise.max(0)));
                                        bill.set(Some(found));
                                    }
                                    Err(err) => error.set(Some(err.message)),
                                }
                                fetching.set(false);
                            });
                        },
                        if fetching() { "Fetching bill…" } else { "Fetch current bill" }
                        Icon { name: "refresh".to_string(), size: 16 }
                    }
                }

                if let Some(found) = bill() {
                    div { class: "alert success",
                        Icon { name: "receipt".to_string(), size: 16 }
                        span {
                            "Bill for {found.customer_name}"
                            if !found.bill_no.is_empty() { " · #{found.bill_no}" }
                            " · due {found.due_date}"
                        }
                    }
                }

                label { class: "field",
                    span { class: "label",
                        "Amount"
                        span { class: "hint", "Min {inr(min_amount)}" }
                    }
                    div { class: "inline-amount",
                        span { "₹" }
                        input {
                            r#type: "tel",
                            inputmode: "decimal",
                            placeholder: "0",
                            value: "{amount}",
                            oninput: move |e| {
                                let clean: String = e
                                    .value()
                                    .chars()
                                    .filter(|c| c.is_ascii_digit() || *c == '.')
                                    .take(10)
                                    .collect();
                                amount.set(clean);
                                error.set(None);
                            },
                        }
                    }
                }
                div { class: "amount-quick",
                    for preset in [100i64, 200, 500, 1000, 2000] {
                        button {
                            class: "chip",
                            onclick: move |_| {
                                let value = (preset * 100).max(min_amount);
                                amount.set(input_rupees(value));
                                error.set(None);
                            },
                            "₹{preset}"
                        }
                    }
                }

                button {
                    class: "btn primary mt-4",
                    disabled: account().trim().len() < 3 || parsed_amount.is_none(),
                    onclick: move |_| {
                        let Some(chosen) = biller() else { return };
                        let Some(value) = parse_rupees(&amount()) else {
                            error.set(Some("Enter the amount to pay.".into()));
                            return;
                        };
                        if value < min_amount {
                            error.set(Some(format!("Minimum payment is {}.", inr(min_amount))));
                            return;
                        }
                        if value > max_amount {
                            error.set(Some(format!("Maximum payment is {}.", inr(max_amount))));
                            return;
                        }
                        if account().trim().len() < 3 {
                            error.set(Some(format!("Enter your {}.", account_label_lower)));
                            return;
                        }
                        let draft = Draft {
                            category_id: draft_cat_id.clone(),
                            category_name: draft_cat_name.clone(),
                            category_icon: draft_cat_icon.clone(),
                            operator_code: None,
                            operator_name: String::new(),
                            biller_id: Some(chosen.id.clone()),
                            biller_name: chosen.name.clone(),
                            account_ref: account().trim().to_string(),
                            circle_code: None,
                            circle_name: String::new(),
                            plan_id: None,
                            amount_paise: value,
                            plan_label: String::new(),
                            coupon: String::new(),
                        };
                        app.nav(Screen::Confirm { draft });
                    },
                    "Continue"
                    Icon { name: "arrow-right".to_string(), size: 18 }
                }
            }

            if let Some(message) = error() {
                div { class: "alert error mt-3",
                    Icon { name: "warning".to_string(), size: 16 }
                    span { "{message}" }
                }
            }

            div { class: "hint mt-3",
                "Payments are debited from your BetaPay wallet. Failed payments are refunded instantly."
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
                    app.toast_msg("Providers refreshed");
                });
            }
        }
    }
}
