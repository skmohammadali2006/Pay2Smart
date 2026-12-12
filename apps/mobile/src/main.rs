mod android;
mod api;
mod app;
mod media;
mod models;
mod screens;
mod session;
mod ui;

fn main() {
    dioxus::launch(app::Root);
}
