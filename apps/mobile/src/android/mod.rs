#[cfg(not(target_os = "android"))]
use dioxus::prelude::*;

#[cfg(target_os = "android")]
mod back;

#[cfg(target_os = "android")]
pub use back::{GlobalBackHandler, set_back_state};

#[cfg(not(target_os = "android"))]
pub fn set_back_state(_depth: usize, _at_root: bool) {}

#[cfg(not(target_os = "android"))]
#[component]
pub fn GlobalBackHandler() -> Element {
    rsx! {}
}
