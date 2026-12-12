//! Image picking + direct-to-Cloudflare-R2 uploads from the WebView.
//!
//! The Rust side asks the `media` edge function for a short-lived presigned
//! PUT URL, then the browser uploads the file without sending the bytes
//! through the edge function. Proof screenshots never touch our servers.

use dioxus::document;
use serde_json::Value;

#[derive(Clone, Debug, PartialEq)]
pub struct PickedImage {
    pub name: String,
    pub content_type: String,
    pub size: i64,
}

const PICK_JS: &str = r#"
(async () => {
  try {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);
    input.click();
    const file = await new Promise((resolve) => {
      input.onchange = () => resolve((input.files && input.files[0]) || null);
      input.oncancel = () => resolve(null);
      setTimeout(() => resolve(null), 180000);
    });
    input.remove();
    if (!file) { dioxus.send(JSON.stringify({ cancelled: true })); return; }
    if (!file.type.startsWith('image/')) {
      dioxus.send(JSON.stringify({ error: 'Choose a JPG, PNG or WEBP image.' }));
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      dioxus.send(JSON.stringify({ error: 'Choose an image smaller than 6 MB.' }));
      return;
    }
    window.__rpPickFile = file;
    dioxus.send(JSON.stringify({ name: file.name, type: file.type, size: file.size }));
  } catch (e) {
    dioxus.send(JSON.stringify({ error: String(e) }));
  }
})();
"#;

pub async fn pick_image() -> Result<Option<PickedImage>, String> {
    let mut eval = document::eval(PICK_JS);
    let raw = eval
        .recv::<String>()
        .await
        .map_err(|_| "Could not open the image picker.".to_string())?;
    let value: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
    if value
        .get("cancelled")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        return Ok(None);
    }
    if let Some(error) = value.get("error").and_then(Value::as_str) {
        return Err(error.to_string());
    }
    Ok(Some(PickedImage {
        name: value
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("proof.jpg")
            .to_string(),
        content_type: value
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or("image/jpeg")
            .to_string(),
        size: value.get("size").and_then(Value::as_i64).unwrap_or(0),
    }))
}

pub async fn upload_picked(upload_url: &str, content_type: &str) -> Result<(), String> {
    let url = serde_json::to_string(upload_url).unwrap_or_else(|_| "\"\"".into());
    let content = serde_json::to_string(content_type).unwrap_or_else(|_| "\"image/jpeg\"".into());
    let script = format!(
        r#"
(async () => {{
  try {{
    const file = window.__rpPickFile;
    if (!file) {{ dioxus.send(JSON.stringify({{ ok: false, error: 'Choose an image first.' }})); return; }}
    const response = await fetch({url}, {{
      method: 'PUT',
      headers: {{ 'Content-Type': {content} }},
      body: file
    }});
    window.__rpPickFile = null;
    if (!response.ok) {{
      let detail = '';
      try {{ detail = (await response.text()).slice(0, 180); }} catch (_) {{}}
      const message = response.status === 403
        ? 'Cloudflare R2 rejected the screenshot (HTTP 403). Check bucket CORS and the R2 upload credentials.'
        : 'Cloudflare R2 upload failed (HTTP ' + response.status + ')' + (detail ? ': ' + detail : '');
      dioxus.send(JSON.stringify({{ ok: false, status: response.status, error: message }}));
      return;
    }}
    dioxus.send(JSON.stringify({{ ok: true, status: response.status }}));
  }} catch (e) {{
    window.__rpPickFile = null;
    const detail = String(e);
    const message = detail.toLowerCase().includes('failed to fetch')
      ? 'Could not reach Cloudflare R2. Check the bucket CORS rules, public upload endpoint and internet connection.'
      : detail;
    dioxus.send(JSON.stringify({{ ok: false, error: message }}));
  }}
}})();
"#
    );
    let mut eval = document::eval(&script);
    let raw = eval
        .recv::<String>()
        .await
        .map_err(|_| "The image upload was interrupted.".to_string())?;
    let value: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
    if value.get("ok").and_then(Value::as_bool).unwrap_or(false) {
        Ok(())
    } else {
        Err(value
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("Could not upload the image. Check your connection and try again.")
            .to_string())
    }
}
