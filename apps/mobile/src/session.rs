use dioxus::document;
use serde_json::Value;

use crate::models::StoredSession;

const SESSION_KEY: &str = "pay2smart.session.v1";
/// Sessions saved before the Pay2Smart rename stay usable after an update.
const LEGACY_SESSION_KEYS: [&str; 2] = ["pay2back.session.v1", "rechargepay.session.v1"];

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
    let script = legacy_clear_script();
    let _ = document::eval(&script);
}

pub async fn load() -> Option<StoredSession> {
    let script = format!(
        "try{{var k=['{SESSION_KEY}',{legacy}];var v=null;for(var i=0;i<k.length;i++){{v=localStorage.getItem(k[i]);if(v){{break;}}}}dioxus.send(JSON.parse(v||'null'));}}catch(_){{dioxus.send(null);}}",
        legacy = legacy_keys_literal()
    );
    let mut eval = document::eval(&script);
    let value = eval.recv::<Value>().await.ok()?;
    if value.is_null() {
        return None;
    }
    serde_json::from_value::<StoredSession>(value).ok()
}

fn legacy_keys_literal() -> String {
    LEGACY_SESSION_KEYS
        .iter()
        .map(|key| format!("'{key}'"))
        .collect::<Vec<_>>()
        .join(",")
}

fn legacy_clear_script() -> String {
    format!(
        "try{{['{SESSION_KEY}',{legacy}].forEach(function(k){{localStorage.removeItem(k);}});}}catch(_){{}}",
        legacy = legacy_keys_literal()
    )
}
