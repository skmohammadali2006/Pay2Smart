# Android build & signing

The mobile app is Rust + Dioxus 0.7.4. It is a real native Android application: Dioxus renders the UI through an Android WebView host, but all logic, networking, state and storage are Rust compiled to ARM. No JavaScript framework and no embedded website.

The APK cannot be built on the Termux phone that wrote this repository (no Android SDK/NDK). Build it on a Linux or macOS machine, a CI runner, or a cloud dev box. Windows works through WSL2.

This guide covers:

1. prerequisites,
2. Rust targets,
3. environment configuration,
4. a browser preview for quick UI work,
5. the Android debug build,
6. the release build,
7. signing with your own keystore,
8. installing and testing on a phone,
9. Play Store notes,
10. troubleshooting.

---

## 1. Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Rust | 1.85+ (edition 2024) | `rustup` recommended |
| Dioxus CLI | 0.7.x | `cargo install dioxus-cli --version 0.7.4 --locked` |
| JDK | 17 | Android Gradle Plugin requires 17; newer JDKs may work but 17 is safest |
| Android SDK | Platform 36, Build-Tools 36.0.0 | Install through Android Studio or `sdkmanager` |
| Android NDK | r28+ (`28.2.13676358`) | Needed for the Rust cross-compile and 16 KB ELF alignment |
| Android Gradle Plugin | 8.5.1+ (Dioxus 0.7.4 generates 8.7.0) | Required for 16 KB page-size packaging |
| Gradle | provided by the generated wrapper | Do not install separately |

### Ubuntu / Debian one-shot

```bash
sudo apt update
sudo apt install -y build-essential pkg-config libssl-dev openjdk-17-jdk unzip curl

# Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"

# Dioxus CLI (this takes several minutes)
cargo install dioxus-cli --version 0.7.4 --locked
```

### Android command-line tools (no Android Studio)

```bash
export ANDROID_HOME="$HOME/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
mkdir -p "$ANDROID_HOME/cmdline-tools"

# Download the latest "command line tools only" zip from
# https://developer.android.com/studio#command-tools and unzip it as:
#   $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager

yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" \
  "platform-tools" \
  "platforms;android-36" \
  "build-tools;36.0.0" \
  "ndk;28.2.13676358"
```

Add to `~/.bashrc` / `~/.zshrc`:

```bash
export ANDROID_HOME="$HOME/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export NDK_HOME="$ANDROID_HOME/ndk/28.2.13676358"
export ANDROID_NDK_HOME="$NDK_HOME"
export ANDROID_NDK_ROOT="$NDK_HOME"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
```

Check:

```bash
adb version
sdkmanager --list_installed | head
ls "$NDK_HOME/toolchains/llvm/prebuilt"
```

The last command should show a host toolchain directory such as `linux-x86_64` or `darwin-x86_64`.

### macOS

```bash
brew install --cask temurin@17
brew install android-commandlinetools
brew install rustup-init && rustup-init -y
cargo install dioxus-cli --version 0.7.4 --locked
```

Then install the SDK packages with `sdkmanager` as above, and add the environment variables to your shell profile.

---

## 2. Add the Android Rust targets

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android i686-linux-android
```

- `aarch64-linux-android` — almost every modern phone (required).
- `armv7-linux-androideabi` — old 32-bit devices (optional).
- `x86_64-linux-android` / `i686-linux-android` — emulators (optional).

For a Play Store AAB you normally ship ARM64 + ARMv7. Add only what you need to keep build time down.

The generated Gradle project may expect all four targets; if a build complains that a target is missing, add it.

---

## 3. Configure the app

The Rust build script reads the **repository-root** `.env` at compile time:

```bash
cd /path/to/betapay
cp .env.example .env
```

Fill in:

```bash
PAY2SMART_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
PAY2SMART_SUPABASE_ANON_KEY=YOUR-ANON-KEY
PAY2SMART_FUNCTIONS_URL=https://YOUR-PROJECT.supabase.co/functions/v1
```

These values are baked into the binary. **Rebuild after changing them.** Only use the anon key; the service-role key must never be in the app.

Other app settings live in:

- `apps/mobile/Cargo.toml` — version (`1.0.1`), release profile (size/LTO/strip).
- `apps/mobile/Dioxus.toml` — app name, bundle identifier `com.betapay.myapp`, icon, min SDK 24, target/compile SDK 36, Android permissions (`INTERNET`, `ACCESS_NETWORK_STATE`).
- `apps/mobile/assets/icon.png` — 512×512 app icon, plus `apps/mobile/assets/logo.svg` for the same mark.
- `apps/mobile/src/fonts.rs` — Satoshi (Fontshare FFL, see `apps/mobile/assets/fonts/LICENSE-Fontshare.txt`) embedded as four static-weight data URIs (400/500/700/900). Data URIs are used instead of an asset URL because the Dioxus asset resolver serves unknown extensions as `text/html`; static faces are used instead of the variable file because some WebViews reject the `font-weight: 300 900` descriptor and silently fall back to Roboto.

If you change the package id (`com.betapay.myapp`) do it **before** the first Play Store upload; it cannot be changed later.

---

## 4. Browser preview (fast iteration)

The same Dioxus code compiles to WebAssembly. This is the quickest way to check layout and animations:

```bash
cd apps/mobile
dx serve --platform web --features web
```

Open the printed `http://localhost:8080` URL. The browser uses the same Supabase project and the same edge functions. CORS works because Supabase allows browser origins by default for REST/Auth and the functions return CORS headers.

The `web` feature is separate from `mobile` on purpose: enabling `mobile` on a wasm target pulls the desktop renderer and its OpenSSL stack, which does not build. `dx` selects `web` with `--features web` for this command.

> The browser preview is a development tool. Shipping the wasm bundle as a website is not the product; the deliverable is the Android APK.

---

## 5. Android debug build

Connect a phone with USB debugging enabled, or start an emulator:

```bash
adb devices
```

From the Rust crate:

```bash
cd apps/mobile
dx serve --platform android
```

The first run downloads Gradle, generates the Android project under `target/dx/`, compiles Rust for the device ABI, and installs the app. Expect 10–25 minutes the first time. Later builds are much faster.

If `dx serve` asks which device to use, pick the serial from `adb devices`.

### Build without installing

```bash
dx build --platform android
# apply the BetaPay launcher icon (Dioxus generates its own default icon)
cd ../.. && node scripts/android-launcher-icon.mjs debug
```

`dx` always writes its stock Android launcher icon, so `scripts/android-launcher-icon.mjs` copies `apps/mobile/android/res` over the generated Gradle project and re-runs Gradle. Skip it only if you are debugging and do not need the branded icon. Regenerate the PNGs with `python3 scripts/generate-icon.py` after changing the mark.

Look for the APK:

```bash
find target/dx -name "*.apk" -print
```

Typical paths:

```
target/dx/pay2smart/debug/android/app/build/outputs/apk/debug/app-debug.apk
target/dx/pay2smart/release/android/app/build/outputs/apk/release/app-release.apk
```

Install it:

```bash
adb install -r path/to/app-debug.apk
```

The package id is `com.betapay.myapp`, matching the package reserved in Google Play Console; it cannot be changed after the first release is uploaded. Builds from before the BetaPay rebrand used `in.pay2smart.app` and `in.pay2back.app`, so they install side by side with the Play package until uninstalled. Each CI run signs the debug APK with a fresh key, so uninstall a previous debug build before installing a newer one (`adb uninstall com.betapay.myapp`).

---

## 6. Release build

Dioxus CLI 0.7.4 runs Gradle's `assembleRelease` task only when it has an Android signing configuration. This repository intentionally keeps signing credentials out of `Dioxus.toml`, so the release process builds unsigned artifacts under Gradle and signs them outside the generated project.

From the repository root:

```bash
cd apps/mobile
dx build --platform android --target aarch64-linux-android --release
cd ../..

# Applies BetaPay launcher resources, patches versionCode, and runs
# Gradle assembleRelease + bundleRelease. Use a new positive integer for
# every Play Store upload.
ANDROID_VERSION_CODE=1 node scripts/android-launcher-icon.mjs release
```

The unsigned outputs are written to:

```text
apps/mobile/target/dx/pay2smart/release/android/app/app/build/outputs/apk/release/app-release-unsigned.apk
apps/mobile/target/dx/pay2smart/release/android/app/app/build/outputs/bundle/release/app-release.aab
```

`versionName` comes from `version` in `apps/mobile/Cargo.toml`. Dioxus 0.7.4 hardcodes generated `versionCode = 1`, so the release script patches it from `ANDROID_VERSION_CODE`. `minSdk`, `targetSdk` and `compileSdk` are 24, 36 and 36 from `Dioxus.toml`, and only `arm64-v8a` Rust code is built. Dioxus 0.7.4 also generates Android Gradle Plugin 8.7.0 (above the 8.5.1 minimum for 16 KB packaging); confirm it in the generated project before release.

Dioxus 0.7.4's template hardcodes `android:extractNativeLibs="true"` in the generated manifest, which causes AGP to compress `libmain.so` inside the APK. In release mode the launcher script patches the generated manifest to `android:extractNativeLibs="false"` and sets `packaging { jniLibs { useLegacyPackaging = false } }` so the native library is stored uncompressed and can be 16 KB page-aligned.

The release profile in `Cargo.toml`:

```toml
[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
strip = true
```

This produces a small, stripped binary. Do not disable LTO unless you are debugging a release-only crash.

### Release build checklist

- [ ] Root `.env` points at the **production** Supabase project, not a staging one.
- [ ] `provider_mode` in Supabase settings is `live` only when the live adapter is configured.
- [ ] The UPI VPA and QR in admin settings are the real business ones.
- [ ] Legal pages are published.
- [ ] `version` in `apps/mobile/Cargo.toml` and `ANDROID_VERSION_CODE` are bumped for the store (versionCode must always increase).
- [ ] The APK/AAB is signed with the release keystore (next section).
- [ ] `aapt2 dump badging` confirms package `com.betapay.myapp`, label `BetaPay`, minSdk 24, targetSdk 36, compileSdk 36, and no `application-debuggable`.
- [ ] Generated AGP is >= 8.5.1, the Rust `.so` has 16 KB-aligned ELF LOAD segments, and the APK `.so` is stored uncompressed and passes `zipalign -c -P 16 4`.

---

## 7. Signing

Android refuses to install an unsigned release APK and Play Console refuses an unsigned AAB. Create an upload keystore **once** and keep it safe; losing it means you cannot update the app with the same upload key. Never commit keystores, passwords, or `key.properties` to the repository.

### 7.1 Create the upload keystore

```bash
mkdir -p ~/keys
chmod 700 ~/keys

export PAY2SMART_STORE_PASSWORD='CHANGE_ME_STORE_PASSWORD'
export PAY2SMART_KEY_PASSWORD='CHANGE_ME_KEY_PASSWORD'

keytool -genkeypair -v \
  -storetype JKS \
  -keystore ~/keys/pay2smart-release.jks \
  -alias pay2smart \
  -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 10000 \
  -storepass:env PAY2SMART_STORE_PASSWORD \
  -keypass:env PAY2SMART_KEY_PASSWORD \
  -dname "CN=BetaPay, OU=Mobile, O=BetaPay, L=Mumbai, ST=Maharashtra, C=IN"

unset PAY2SMART_STORE_PASSWORD PAY2SMART_KEY_PASSWORD
chmod 600 ~/keys/pay2smart-release.jks
```

Back up `pay2smart-release.jks`, the alias (`pay2smart`), and both passwords somewhere offline. `*.jks`, `*.keystore`, `local.properties`, and `release-artifacts/` are ignored by `.gitignore`.

### 7.2 Sign the release APK with `apksigner`

This works even when the Gradle project is regenerated by `dx` on every build. Use `-P 16` so native libraries are aligned for 16 KB page-size devices (required for Android 15+).

```bash
BT="$ANDROID_HOME/build-tools/36.0.0"

# 1. locate the unsigned release APK
APK=$(find apps/mobile/target/dx/pay2smart/release/android \
  -path '*/outputs/apk/release/*-unsigned.apk' | head -n 1)
echo "$APK"

export PAY2SMART_STORE_PASSWORD='CHANGE_ME_STORE_PASSWORD'
export PAY2SMART_KEY_PASSWORD='CHANGE_ME_KEY_PASSWORD'

# 2. align for 16 KB pages
"$BT/zipalign" -P 16 -f 4 "$APK" /tmp/betapay-aligned.apk

# 3. sign (v1 + v2 + v3)
"$BT/apksigner" sign \
  --ks ~/keys/pay2smart-release.jks \
  --ks-key-alias pay2smart \
  --ks-pass env:PAY2SMART_STORE_PASSWORD \
  --key-pass env:PAY2SMART_KEY_PASSWORD \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --v4-signing-enabled false \
  --out /tmp/betapay-release-signed.apk \
  /tmp/betapay-aligned.apk

# 4. verify (minSdk 24 verifies with v2/v3; check v1 separately)
"$BT/apksigner" verify --verbose --print-certs /tmp/betapay-release-signed.apk
"$BT/apksigner" verify --min-sdk-version 21 --verbose /tmp/betapay-release-signed.apk
"$BT/zipalign" -c -P 16 4 /tmp/betapay-release-signed.apk

unset PAY2SMART_STORE_PASSWORD PAY2SMART_KEY_PASSWORD
```

If a build ever produced an already-signed APK, sign the aligned copy anyway; `apksigner` replaces the old signature.

### 7.3 Configure Gradle signing (optional, not used by CI)

The Android project is generated under `target/dx/...` and can be overwritten. To let Gradle sign release builds directly, copy or patch the generated Gradle module and add a release `signingConfigs` block plus `signingConfig = signingConfigs.getByName("release")` under `buildTypes.release`. Read `PAY2SMART_STORE_FILE`, `PAY2SMART_STORE_PASSWORD`, `PAY2SMART_KEY_ALIAS`, and `PAY2SMART_KEY_PASSWORD` from environment variables or `~/.gradle/gradle.properties` — never from a committed file. Dioxus's own `[bundle.android]` table does not support environment expansion and writes passwords into the generated `build.gradle.kts`, so the release workflow deliberately signs the outputs after Gradle finishes instead.

### 7.4 Sign the Play Store AAB

Android App Bundles use a JAR signature. Sign the unsigned AAB with `jarsigner` using the same upload key:

```bash
AAB=$(find apps/mobile/target/dx/pay2smart/release/android \
  -path '*/outputs/bundle/release/*.aab' | head -n 1)
echo "$AAB"

export PAY2SMART_STORE_PASSWORD='CHANGE_ME_STORE_PASSWORD'
export PAY2SMART_KEY_PASSWORD='CHANGE_ME_KEY_PASSWORD'

jarsigner \
  -keystore ~/keys/pay2smart-release.jks \
  -storepass:env PAY2SMART_STORE_PASSWORD \
  -keypass:env PAY2SMART_KEY_PASSWORD \
  -sigalg SHA256withRSA -digestalg SHA-256 \
  -signedjar /tmp/betapay-release.aab \
  "$AAB" pay2smart

jarsigner -verify /tmp/betapay-release.aab

unset PAY2SMART_STORE_PASSWORD PAY2SMART_KEY_PASSWORD
```

`jarsigner -verify` exits successfully and prints `jar verified.` with warnings that the upload certificate is self-signed and untimestamped; those warnings are expected. Do not use `-strict` for this check because it returns a non-zero status for those warnings.

### 7.5 Play Store publishing

Upload the signed `.aab` to Play Console, not the APK. Play Console will re-sign with its own app-signing key if you enrol in Play App Signing (recommended); keep your upload keystore for future uploads. The signed APK is for direct installation and device testing.

`versionCode` must increase for every Play upload. Build it with `ANDROID_VERSION_CODE=<next>` as shown in section 6, and verify the generated module before uploading:

```bash
GRADLE=$(grep -Rl 'applicationId = "com.betapay.myapp"' \
  apps/mobile/target/dx/pay2smart/release/android --include='build.gradle.kts' | head -n 1)
# Example: .../release/android/app/app/build.gradle.kts
grep -E 'applicationId|versionCode|versionName|minSdk|targetSdk|compileSdk' "$GRADLE"
grep -E 'com.android.tools.build:gradle' "$(dirname "$(dirname "$GRADLE")")/build.gradle.kts"

"$ANDROID_HOME/build-tools/36.0.0/aapt2" dump badging /tmp/betapay-release-signed.apk \
  | grep -E "^(package:|minSdkVersion:|targetSdkVersion:|application-label:)"
```

### 7.6 Verify 16 KB page-size support

Google Play requires apps targeting API 35+ to support 16 KB memory pages. Dioxus 0.7.4 generates AGP 8.7.0 (>= 8.5.1); NDK r28 links ELF segments at 16 KB by default, AGP packages `.so` files uncompressed and page-aligned, and `zipalign -P 16` aligns the APK.

```bash
READELF="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"

# 1. Verify every ELF LOAD segment is aligned to at least 0x4000 (16 KB).
#    Check both the APK's and AAB's lib/arm64-v8a/libmain.so.
unzip -lv /tmp/betapay-release-signed.apk 'lib/arm64-v8a/libmain.so'  # must say Stored
unzip -p /tmp/betapay-release-signed.apk lib/arm64-v8a/libmain.so > /tmp/betapay-lib.so
"$READELF" -lW /tmp/betapay-lib.so | awk '$1 == "LOAD" { print $NF }'
# Each alignment must be >= 0x4000.

# 2. Verify the signed APK is still 16 KB-aligned.
"$ANDROID_HOME/build-tools/36.0.0/zipalign" -c -P 16 4 /tmp/betapay-release-signed.apk
```

The GitHub Actions release workflow performs all these checks automatically and fails the build if AGP < 8.5.1, any ELF LOAD segment is below 16 KB, the APK `.so` is compressed, or `zipalign` fails.

Release checklist for the signed bundle:

- Package id is `com.betapay.myapp`, label is `BetaPay`.
- `versionName` matches `apps/mobile/Cargo.toml`; `versionCode` is the new `ANDROID_VERSION_CODE`.
- `minSdk` is 24; `targetSdk` and `compileSdk` are 36.
- Only `arm64-v8a` native code is packaged.
- Generated AGP is >= 8.5.1 (8.7.0 with Dioxus 0.7.4), and `libmain.so` has 16 KB-aligned ELF LOAD segments.
- APK `.so` is stored uncompressed; `zipalign -c -P 16 4` passes.
- APK/AAB are signed with the same upload keystore and verified with `apksigner`/`jarsigner`; the signer certificate matches the upload keystore.
- No debug key, `.env`, keystore, or service-role key is packaged.

---

## 8. Install and test on a phone

```bash
adb install -r /tmp/betapay-release-signed.apk
adb shell am start -n com.betapay.myapp/.MainActivity
```

The activity name may differ in the generated project; `adb shell monkey -p com.betapay.myapp 1` launches it without knowing the activity.

### Smoke test on a real device

1. Splash appears, then login.
2. Sign up with a new email, or sign in with an existing customer.
3. Set a TPIN in Profile.
4. Add money: create a top-up, see the UPI ID and QR, submit UTR + screenshot.
5. Approve the top-up in the admin; refresh the wallet.
6. Make a recharge; confirm the debit and the receipt.
7. Force a failure (demo account ending `0000`) and confirm the refund.
8. Open a legal page; confirm the content loads from Supabase.
9. Open Support; create a ticket and reply from the admin.
10. Kill the app, reopen: the session restores without a new login.

### Network checks

```bash
adb logcat | grep -i "pay2smart\|betapay\|rust\|dioxus"
```

If every request fails, confirm the phone has internet and the build’s `.env` URL is the real project. A `401` on Auth means the anon key is wrong; a `404` on functions means `PAY2SMART_FUNCTIONS_URL` is wrong.

---

## 9. Versioning and updates

- Bump `version` in `apps/mobile/Cargo.toml` (used as `versionName`) for each release.
- Pass a strictly higher `ANDROID_VERSION_CODE` to the release build for every Play upload; versionCode cannot be reused.
- Keep a `CHANGELOG.md` entry.
- Never change the application id after publishing.
- Keep the same upload signing key for every update and back it up offline.
- The app checks Supabase settings on launch, so UPI details, limits, banners, legal pages and support contacts can change without a new APK. Only Rust/UI changes require a release.

---

## 10. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `error: linker cc not found` / `clang: not found` | NDK path not set | Export `NDK_HOME`; confirm `ls $NDK_HOME/toolchains/llvm/prebuilt` |
| `failed to find tool aarch64-linux-android-clang` | target not installed or NDK incomplete | `rustup target add aarch64-linux-android`; reinstall NDK |
| Gradle “Unsupported class file major version” | wrong JDK | Use JDK 17 (`java -version`) |
| `SDK location not found` | `ANDROID_HOME` missing in the Gradle environment | Export it and `source` your shell profile; for CI, write `local.properties` with `sdk.dir=...` |
| `openssl-sys` build failure on wasm | `mobile` feature was enabled for wasm | Use `--features web` for browser previews; keep `mobile` for Android |
| `dx` says “no android device found” | USB debugging off | `adb devices`, accept the RSA prompt on the phone |
| App installs but shows a blank screen | wrong bundle id or a panic | `adb logcat`; run a debug build and check the Rust panic |
| “App not installed” on release APK | unsigned or signed with a different key | Sign with the release keystore; uninstall the old copy if the key changed |
| Login works in browser but not on phone | `.env` baked at build time is wrong | Fix `.env`, `cargo clean -p pay2smart` (or `dx clean`), rebuild |
| Uploads fail only on the phone | R2 CORS blocks the WebView origin | Use `"AllowedOrigins": ["*"]` in the R2 CORS policy |
| Play Console rejects the AAB | `versionCode` not incremented, target SDK too low, or 16 KB check fails | Increment versionCode; target SDK 36 is configured; confirm AGP >= 8.5.1, NDK r28 ELF alignment and `zipalign -P 16` |
| Huge APK | debug build | Use `--release`; LTO and strip are already enabled |

### Clean builds

Generated Android files can go stale after a Dioxus upgrade:

```bash
cd apps/mobile
cargo clean
rm -rf target/dx
dx build --platform android --target aarch64-linux-android --release
cd ../..
ANDROID_VERSION_CODE=1 node scripts/android-launcher-icon.mjs release
```

Then sign the outputs as described in section 7.

---

## 11. CI release workflow (GitHub Actions)

`.github/workflows/android-release.yml` (workflow name **Build Signed Android Release**) builds, signs, and validates both release artifacts on a manual dispatch. It uses JDK 17, Android API 36, Build Tools 36.0.0, NDK 28.2.13676358 and Dioxus CLI 0.7.4. It requires these repository secrets:

| Secret | Value |
| --- | --- |
| `PAY2SMART_SUPABASE_URL` | Production Supabase project URL (legacy `PAY2BACK_*` / `RECHARGEPAY_*` names also work as fallback) |
| `PAY2SMART_SUPABASE_ANON_KEY` | Public Supabase anon/publishable key; the workflow rejects `service_role` keys |
| `PAY2SMART_FUNCTIONS_URL` | Production functions URL (`https://<project>.supabase.co/functions/v1`) |
| `PAY2SMART_RELEASE_KEYSTORE_BASE64` | Single-line base64 of `pay2smart-release.jks` |
| `PAY2SMART_RELEASE_STORE_PASSWORD` | Keystore password |
| `PAY2SMART_RELEASE_KEY_ALIAS` | `pay2smart` (legacy alias kept for signing continuity) |
| `PAY2SMART_RELEASE_KEY_PASSWORD` | Key password |

Encode the keystore without newlines when setting the secret:

```bash
base64 < ~/keys/pay2smart-release.jks | tr -d '\n\r' | gh secret set PAY2SMART_RELEASE_KEYSTORE_BASE64
```

Run it from GitHub **Actions → Build Signed Android Release → Run workflow**, or:

```bash
gh workflow run android-release.yml -f version_code=2
```

Pass a higher `version_code` for each new Play upload. The job:

1. validates the production URL values and anon key role, without printing secrets;
2. installs JDK 17, Android SDK platform 36, Build Tools 36.0.0, NDK 28.2.13676358, Rust and Dioxus CLI 0.7.4;
3. builds the release Rust library, applies the BetaPay launcher resources, patches `versionCode`, and runs Gradle `assembleRelease` + `bundleRelease` with the generated Gradle project;
4. inspects the generated project: asserts package `com.betapay.myapp`, version, minSdk 24, target/compile SDK 36, and AGP >= 8.5.1 (Dioxus 0.7.4 generates 8.7.0), and prints the Gradle wrapper version;
5. signs the 16 KB-aligned APK with `apksigner` (v1/v2/v3, `zipalign -P 16`) and the AAB with `jarsigner`, then verifies both signatures and that both signer certificates match the upload keystore;
6. validates APK badging (package, version, label `BetaPay`, minSdk 24, targetSdk 36, compileSdk 36, not debuggable), `arm64-v8a`-only native code, ELF LOAD segment alignment >= 16 KB in both APK and AAB, uncompressed Stored `.so` in the APK, `zipalign -c -P 16 4`, and absence of keystore/`.env` files;
7. uploads artifact `betapay-android-release-vc<version_code>` containing the signed APK, signed AAB, upload certificate PEM, and `SHA256SUMS.txt` (retained 90 days).

The workflow decodes the keystore only into `$RUNNER_TEMP` and deletes it in an `always()` cleanup step. The APK, AAB, and public certificate are the only release files uploaded. Download the artifact zip from the workflow run page, or with:

```bash
gh run download <run-id> -n betapay-android-release-vc<version_code> -D release-artifacts
```

The test APK workflow `.github/workflows/android-apk.yml` uses the same Android 36 / NDK r28 toolchain.
