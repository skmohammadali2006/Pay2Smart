use std::path::Path;

fn main() {
    println!("cargo:rerun-if-env-changed=RECHARGEPAY_SUPABASE_URL");
    println!("cargo:rerun-if-env-changed=RECHARGEPAY_SUPABASE_ANON_KEY");
    println!("cargo:rerun-if-env-changed=RECHARGEPAY_FUNCTIONS_URL");

    // .env lives at the repository root (two levels above this crate), matching
    // the admin app and Supabase CLI. Only public client values are read here.
    let manifest_dir =
        std::env::var("CARGO_MANIFEST_DIR").expect("Cargo provides CARGO_MANIFEST_DIR");
    let root_env = Path::new(&manifest_dir).join("../../.env");
    println!("cargo:rerun-if-changed={}", root_env.display());
    let _ = dotenvy::from_path(&root_env);

    for key in [
        "RECHARGEPAY_SUPABASE_URL",
        "RECHARGEPAY_SUPABASE_ANON_KEY",
        "RECHARGEPAY_FUNCTIONS_URL",
    ] {
        if let Ok(value) = std::env::var(key) {
            println!("cargo:rustc-env={key}={value}");
        }
    }
}
