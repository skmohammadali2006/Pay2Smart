use std::sync::{
    Mutex, OnceLock,
    atomic::{AtomicBool, AtomicUsize, Ordering},
};

use dioxus::prelude::*;
use jni::{
    JNIEnv,
    objects::JObject,
    sys::{JNI_FALSE, JNI_TRUE, jboolean},
};
use tokio::sync::mpsc::{self, UnboundedSender};

use crate::app::App;

/// Number of screens on the app's own navigation stack.
static BACK_DEPTH: AtomicUsize = AtomicUsize::new(1);
/// True when the top screen is Home, auth, or mandatory TPIN setup, where
/// Android should be allowed to close the activity (never bypass setup).
static BACK_AT_ROOT: AtomicBool = AtomicBool::new(true);
static BACK_TX: OnceLock<Mutex<Option<UnboundedSender<()>>>> = OnceLock::new();

pub fn set_back_state(depth: usize, at_root: bool) {
    BACK_DEPTH.store(depth.max(1), Ordering::Release);
    BACK_AT_ROOT.store(at_root, Ordering::Release);
}

fn register_back_handler(tx: UnboundedSender<()>) {
    let sender = BACK_TX.get_or_init(|| Mutex::new(None));
    if let Ok(mut current) = sender.lock() {
        *current = Some(tx);
    }
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_dev_dioxus_main_MainActivity_onBack(
    _env: JNIEnv<'_>,
    _activity: JObject<'_>,
) -> jboolean {
    // At the true root (Home or auth) let Android finish the activity. Every
    // other screen is handled inside the app, including a tab at stack depth 1
    // which should return to Home instead of closing.
    if BACK_DEPTH.load(Ordering::Acquire) <= 1 && BACK_AT_ROOT.load(Ordering::Acquire) {
        return JNI_FALSE;
    }

    let Some(sender) = BACK_TX.get() else {
        return JNI_FALSE;
    };
    let Ok(sender) = sender.lock() else {
        return JNI_FALSE;
    };

    match sender.as_ref().map(|tx| tx.send(()).is_ok()) {
        Some(true) => JNI_TRUE,
        _ => JNI_FALSE,
    }
}

#[component]
pub fn GlobalBackHandler() -> Element {
    let app = use_context::<App>();

    use_hook(move || {
        let (tx, mut rx) = mpsc::unbounded_channel::<()>();
        register_back_handler(tx);

        spawn(async move {
            while rx.recv().await.is_some() {
                app.back();
            }
        });
    });

    rsx! {}
}
