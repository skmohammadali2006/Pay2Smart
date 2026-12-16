mod android;
mod api;
mod app;
mod fonts;
mod media;
mod models;
mod screens;
mod session;
mod ui;

fn main() {
    dioxus::launch(app::Root);
}
