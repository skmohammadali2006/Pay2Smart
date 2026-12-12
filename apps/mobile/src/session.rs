use dioxus::document;
use serde_json::Value;

use crate::models::StoredSession;

const SESSION_KEY: &str = "rechargepay.session.v1";

/// Persist the Supabase session payload in the WebView's local storage.
/// Access tokens are short-lived; the refresh token is exchanged with GoTrue
/// on launch when the access token is close to expiring.
pub fn save(session: &StoredSession) {
    let Ok(json) = serde_json::to_string(session) else {
        return;
    };
    let Ok(literal) = serde_json::to_string(&json) else {
        return;
    };
    let script = format!("try{{localStorage.setItem('{SESSION_KEY}', {literal});}}catch(_){{}}");
    let _ = document::eval(&script);
}

/// Persist a new login or refresh session and wait for the WebView to confirm
/// that localStorage has been updated before entering the authenticated app.
pub async fn save_and_wait(session: &StoredSession) {
    let Ok(json) = serde_json::to_string(session) else {
        return;
    };
    let Ok(literal) = serde_json::to_string(&json) else {
        return;
    };
    let script = format!(
        "try{{localStorage.setItem('{SESSION_KEY}', {literal});dioxus.send(true);}}catch(_){{dioxus.send(false);}}"
    );
    let mut eval = document::eval(&script);
    let _ = eval.recv::<bool>().await;
}

pub fn clear() {
    let script = format!("try{{localStorage.removeItem('{SESSION_KEY}');}}catch(_){{}}");
    let _ = document::eval(&script);
}

pub async fn load() -> Option<StoredSession> {
    let script = format!(
        "try{{dioxus.send(JSON.parse(localStorage.getItem('{SESSION_KEY}')||'null'));}}catch(_){{dioxus.send(null);}}"
    );
    let mut eval = document::eval(&script);
    let value = eval.recv::<Value>().await.ok()?;
    if value.is_null() {
        return None;
    }
    serde_json::from_value::<StoredSession>(value).ok()
}
