use std::path::Path;

fn main() {
    for (current, legacy) in [
        ("PAY2BACK_SUPABASE_URL", "RECHARGEPAY_SUPABASE_URL"),
        (
            "PAY2BACK_SUPABASE_ANON_KEY",
            "RECHARGEPAY_SUPABASE_ANON_KEY",
        ),
        ("PAY2BACK_FUNCTIONS_URL", "RECHARGEPAY_FUNCTIONS_URL"),
    ] {
        println!("cargo:rerun-if-env-changed={current}");
        println!("cargo:rerun-if-env-changed={legacy}");
    }

    // .env lives at the repository root (two levels above this crate), matching
    // the admin app and Supabase CLI. Only public client values are read here.
    let manifest_dir =
        std::env::var("CARGO_MANIFEST_DIR").expect("Cargo provides CARGO_MANIFEST_DIR");
    let root_env = Path::new(&manifest_dir).join("../../.env");
    println!("cargo:rerun-if-changed={}", root_env.display());
    let _ = dotenvy::from_path(&root_env);

    // Accept the previous RECHARGEPAY_* names during the Pay2Back rename so an
    // existing .env or GitHub secret keeps working without an edit.
    for (current, legacy) in [
        ("PAY2BACK_SUPABASE_URL", "RECHARGEPAY_SUPABASE_URL"),
        (
            "PAY2BACK_SUPABASE_ANON_KEY",
            "RECHARGEPAY_SUPABASE_ANON_KEY",
        ),
        ("PAY2BACK_FUNCTIONS_URL", "RECHARGEPAY_FUNCTIONS_URL"),
    ] {
        let value = std::env::var(current).or_else(|_| std::env::var(legacy));
        if let Ok(value) = value {
            println!("cargo:rustc-env={current}={value}");
        }
    }
}
