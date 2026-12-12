use dioxus::prelude::*;

#[cfg(target_os = "android")]
mod back;

#[cfg(target_os = "android")]
pub use back::{GlobalBackHandler, set_back_depth};

#[cfg(not(target_os = "android"))]
pub fn set_back_depth(_depth: usize) {}

#[cfg(not(target_os = "android"))]
#[component]
pub fn GlobalBackHandler() -> Element {
    rsx! {}
}
