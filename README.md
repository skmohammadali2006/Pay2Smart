# BetaPay

BetaPay is an India-first recharge and bill-payment product:

- **Mobile app** — a native Android app written in Rust with Dioxus 0.7 (no Flutter, no React Native, no WebView wrapper around a website). It talks to Supabase Auth and REST directly and to Supabase Edge Functions for money movement.
- **Backend** — Supabase Postgres with row-level security, `SECURITY DEFINER` money functions, and Deno edge functions for recharges, top-ups, support and media uploads.
- **Admin website** — a separate React 19 + Vite + Tailwind console for staff. It can review top-up proofs, refund orders, edit the catalogue, publish legal pages, manage staff and control app settings without shipping an app update.
- **Image storage** — Cloudflare R2. The apps upload directly to R2 with short-lived presigned URLs issued by the `media` edge function; Postgres only stores the public URL.

The product is complete as source. It has **not** been connected to a live Supabase or Cloudflare project yet, and the APK must be built on a machine with the Android SDK/NDK (see [docs/android-build.md](docs/android-build.md)).

---

## Repository layout

```
.
├── apps/
│   ├── mobile/                 Rust + Dioxus Android app
│   │   ├── src/
│   │   │   ├── api.rs          Supabase Auth, REST and edge-function client
│   │   │   ├── app.rs          Routing, boot/refresh, session state
│   │   │   ├── media.rs        Image picker + direct R2 upload (WebView bridge)
│   │   │   ├── models.rs       Wire models
│   │   │   ├── ui.rs           Design system (CSS) and icons
│   │   │   └── screens/        One file per screen
│   │   └── Dioxus.toml
│   └── admin/                  React admin console
│       └── src/
│           ├── lib/            Supabase client, auth, R2 upload, types
│           └── pages/          Dashboard, orders, top-ups, content, settings…
├── supabase/
│   ├── migrations/             Schema → functions → RLS → seed (run in order)
│   ├── functions/
│   │   ├── recharge/           Wallet recharge / bill payment engine
│   │   ├── provider/           Staff-only Robotik/ZivPe requery and balance checks
│   │   ├── provider-callback/  Public ZivPe callback (re-verified, idempotent)
│   │   ├── topup/              UPI top-up requests + proof submission
│   │   ├── support/            Tickets and messages
│   │   ├── media/              Presigned Cloudflare R2 uploads
│   │   └── _shared/            Auth, HTTP, DB, Robotik/ZivPe/settlement helpers
│   └── config.toml             Local Supabase stack settings
├── scripts/
│   ├── test-db.mjs             Runs every migration in PGlite and exercises money paths
│   └── test-provider.mjs       Checks Robotik/ZivPe routing, adapters and redaction
├── docs/                       Setup and deployment guides
└── .env.example                Public client configuration template
```

---

## How money works

All amounts are **integer paise** (`₹1 = 100`). No floats.

1. **Top-up (money in).** The customer picks an amount. The app creates a `pending` top-up and shows the configured UPI ID and QR. The customer pays in any UPI app, then submits the UTR and a payment screenshot. The screenshot goes to Cloudflare R2. Staff open the admin queue, check the UTR against the bank statement, and approve or reject. Approval credits the wallet exactly once (`wallet_apply` is idempotent by reference).
2. **Recharge / bill (money out).** The customer's 4-digit TPIN is verified and the order is created via `start_recharge`. A coupon reduces the wallet debit immediately; site-wide cashback is credited only after success. In live mode the full recharge/bill value (before coupon) is sent to ZivPe for every service except Airtel, Vi and Jio mobile prepaid recharge, which go to Robotik. A `pending` response keeps the order `processing` and is settled only by status check or the ZivPe callback, never resubmitted or refunded speculatively. A provider failure refunds the discounted payable once and writes a refund ledger entry.
3. **Every wallet mutation** goes through `wallet_apply`, which locks the wallet row, writes a ledger entry with `balance_after_paise`, and refuses duplicate `(kind, reference)` pairs.

See [supabase/migrations/20261212000200_functions.sql](supabase/migrations/20261212000200_functions.sql) for the full engine.

---

## Quick start

### 0. Prerequisites

- Node.js 20+ and pnpm 9+
- Rust 1.85+ with `wasm32-unknown-unknown` (for a browser preview) or the Android SDK/NDK (for the APK)
- Supabase CLI (recommended) and a Supabase project
- A Cloudflare account with R2 enabled

### 1. Configure the public keys

```bash
cp .env.example .env
# edit .env: PAY2SMART_SUPABASE_URL, PAY2SMART_SUPABASE_ANON_KEY,
#            PAY2SMART_FUNCTIONS_URL (and VITE_* for the admin)
cp apps/admin/.env.example apps/admin/.env.local
```

Only the **anon / publishable** key goes in these files. The service-role key must only live in Supabase Edge Function secrets.

### 2. Set up Supabase

Follow [docs/supabase-setup.md](docs/supabase-setup.md). It covers project creation, running every migration, Auth email settings, deploying the six edge functions, secrets (including `ZIVPE_API_TOKEN` and `ROBOTIK_API_TOKEN`), ZivPe callback registration, and creating the first staff admin.

### 3. Set up Cloudflare R2

Follow [docs/cloudflare-r2-setup.md](docs/cloudflare-r2-setup.md). It covers the bucket, API token, public domain, CORS rules, and the five `R2_*` function secrets.

### 4. Run the database checks (no cloud needed)

```bash
pnpm install
pnpm test:db
pnpm test:provider
```

`test:db` boots an in-process Postgres (PGlite), applies all migrations, and asserts the money rules: top-up credit once, order debit, idempotent replay, refunds, coupon/cashback accounting, provider routing metadata, pending/settlement throttling, TPIN, RLS isolation and blocked direct wallet writes. `test:provider` uses Node’s built-in TypeScript support to check ZivPe/Robotik routing, ZivPe bill fetch/pay and status mapping, customer-safe failure copy (including hiding “No active MyJio plan” diagnostics) and token redaction.

### 5. Run the admin locally

```bash
pnpm admin:dev          # http://localhost:5173
```

Sign in with the staff user you created in the Supabase guide.

### 6. Run the mobile app

Browser preview (fast UI iteration):

```bash
cd apps/mobile
dx serve --platform web --features web
```

Android build:

```bash
cd apps/mobile
dx build --platform android --release
```

Full details, including signing and installing the APK: [docs/android-build.md](docs/android-build.md).

### Build a test APK on GitHub Actions

The repository includes a manual **Build Android APK** workflow at
`.github/workflows/android-apk.yml`.

1. In GitHub open **Settings → Secrets and variables → Actions → New repository secret**.
2. Add these three secrets (use the same Supabase project):
   - `PAY2SMART_SUPABASE_URL`
   - `PAY2SMART_SUPABASE_ANON_KEY`
   - `PAY2SMART_FUNCTIONS_URL`
3. Open **Actions → Build Android APK → Run workflow** and choose the `main` branch.
4. When it completes, download the `betapay-android-test` artifact. It contains the APK for testing; it is not a Play Store release.

The workflow installs Java, Android SDK/NDK, Rust and Dioxus CLI on GitHub's runner. It builds the Android app and retains the artifact for 14 days. The anon key is intended for client use; never add the Supabase service-role key as a workflow secret or app build value.

### Build signed release APK + Play Store AAB on GitHub Actions

The production release workflow is `.github/workflows/android-release.yml` (**Build Signed Android Release**). It builds both artifacts with JDK 17, Android API 36, Build Tools 36.0.0, NDK 28.2.13676358 and Dioxus CLI 0.7.4; signs them with the upload keystore; and validates package id, version, SDK levels, label, `arm64-v8a`-only native code, generated AGP >= 8.5.1, 16 KB page-size ELF/APK/AAB alignment, and signatures.

Add these repository secrets (the Supabase three fall back to existing legacy names):

- `PAY2SMART_RELEASE_KEYSTORE_BASE64` — single-line base64 of the upload keystore
- `PAY2SMART_RELEASE_STORE_PASSWORD`
- `PAY2SMART_RELEASE_KEY_ALIAS` — `pay2smart` (legacy alias kept for signing continuity)
- `PAY2SMART_RELEASE_KEY_PASSWORD`

Run **Actions → Build Signed Android Release → Run workflow**, entering the next `version_code`, then download artifact `betapay-android-release-vc<version_code>`. It contains the signed release APK (for installation/testing), the signed AAB (upload to Play Console), the upload certificate PEM, and `SHA256SUMS.txt`. Full setup and local signing commands are in [docs/android-build.md](docs/android-build.md#6-release-build).

### 7. Deploy the admin

Follow [docs/admin-deploy.md](docs/admin-deploy.md) for Vercel / Netlify / Cloudflare Pages, SPA rewrites, environment variables and security hardening.

---

## Feature map

### Mobile app

| Area | What it does |
| --- | --- |
| Splash | Branded splash with animated logo and progress bar while the session is restored |
| Auth | Email + password sign-in, sign-up with name and optional referral code, password reset email, legal links |
| Home | Wallet balance, quick actions, grouped service grid, carousel banners, announcement, recent activity |
| Services | Mobile, DTH, FASTag, electricity, water, gas, broadband, credit card, loan, insurance, metro, municipal and more; plans, operators, circles, billers, bill fetch |
| Confirm | TPIN entry, coupon validation, exact payable amount, full summary |
| Result | Success / failure receipt, refund explanation, order shortcut |
| Wallet | Balance, fixed UPI ID and QR, UTR + screenshot proof upload, pending and past top-ups, 40-entry ledger |
| Orders | Paginated history, status filters, full receipt with provider reference |
| Support | WhatsApp hand-off and tracked tickets with threaded replies |
| Profile | Edit name/phone, referral code, TPIN management, legal pages, app/version, sign out |
| Notifications | Inbox with deep links to wallet, orders or support |

### Admin console

Dashboard metrics, order search/refund, customer search and detail, wallet adjustments, top-up proof queue with screenshot preview, coupons, catalogue (categories/operators/circles/plans/billers), banners and legal page editor, support inbox, broadcast notifications, app settings (including UPI QR upload, tagline and sign-up switch), audit log, and staff/role management.

Roles: `admin` (everything), `ops` (catalogue, content, money), `support` (tickets only).

---

## Security notes

- RLS is enabled on every customer table. Customers can read their own rows; wallet writes are blocked outside the `SECURITY DEFINER` functions.
- Edge functions verify the Supabase access token with GoTrue (`admin.auth.getUser`) and then load the profile; blocked/closed accounts are refused.
- The service-role key never reaches the mobile app or the admin bundle.
- Admin R2 uploads go through the same `media` function; customers may only upload to `topups/` and `support/`.
- UTRs are unique among `pending` and `paid` top-ups, so one bank transfer cannot be claimed twice.
- Every admin money action is audited (`audit_log`).

---

## Where to go next

- [Supabase setup](docs/supabase-setup.md)
- [Cloudflare R2 setup](docs/cloudflare-r2-setup.md)
- [Admin deployment](docs/admin-deploy.md)
- [Android build & signing](docs/android-build.md)
- [Architecture notes](docs/architecture.md)
