# Architecture notes

This document explains how the pieces fit together and why. Read it before changing money code, RLS, or the mobile boot sequence.

---

## 1. Components

```
┌────────────────────────┐        ┌────────────────────────────┐
│  Android app           │        │  Admin website             │
│  Rust + Dioxus 0.7     │        │  React 19 + Vite           │
│  apps/mobile           │        │  apps/admin                │
└───────────┬────────────┘        └─────────────┬──────────────┘
            │ Supabase Auth (email/password)     │ Supabase Auth (staff)
            │ PostgREST (RLS)                    │ PostgREST (RLS)
            │ Edge Functions                     │ Edge Functions (media)
            │                                    │
            └───────────────┬────────────────────┘
                            ▼
                ┌───────────────────────────┐
                │ Supabase                  │
                │  Postgres + RLS           │
                │  Auth (GoTrue)            │
                │  Edge Functions (Deno)    │
                └─────────────┬─────────────┘
                              │ presigned PUT
                              ▼
                ┌───────────────────────────┐
                │ Cloudflare R2             │
                │  public images + proofs   │
                └───────────────────────────┘
```

There is no custom application server. Postgres functions are the transactional core; edge functions are thin orchestration and signature layers.

---

## 2. Identity

### Customers

1. The app calls GoTrue directly:
   - `POST /auth/v1/signup` with `email`, `password`, and `data.full_name` / `data.referral_code`.
   - `POST /auth/v1/token?grant_type=password` for login.
   - `POST /auth/v1/token?grant_type=refresh_token` to rotate an expired session.
   - `POST /auth/v1/recover` for password reset.
2. An `after insert on auth.users` trigger (`handle_new_user`) creates:
   - `profiles` with the same UUID, email, optional phone, name and a generated referral code;
   - `wallets` with zero balance;
   - a welcome notification;
   - optional referral bonuses to the new user and the referrer.
3. The app fetches the profile with `rpc/get_my_profile`, which returns email, phone, referral code, TPIN state and wallet balance in one call.
4. Access and refresh tokens are stored in `localStorage` on the WebView host. On launch, a token still valid for more than 60 seconds is used directly; otherwise the refresh token is exchanged. A failed refresh returns to the login screen.

### Staff

Staff are separate Auth users with a row in `public.staff` (`admin`, `ops`, `support`). `is_staff(roles)` is used by every admin policy and money function. Staff do not need a customer profile.

### Tokens in edge functions

`_shared/auth.ts` calls `admin.auth.getUser(token)` rather than verifying an HS256 secret. This works with Supabase’s legacy JWT secret and with the newer asymmetric signing keys. It also catches revoked users immediately.

---

## 3. Money model

All amounts are integer **paise**. The database owns every balance change.

### `wallet_apply`

```
wallet_apply(p_user, p_delta, p_kind, p_ref_type, p_ref_id, p_note)
```

- Locks the wallet row (`select … for update`).
- If `(p_kind, p_ref_type, p_ref_id)` already exists in the ledger, returns the existing balance instead of applying twice.
- Inserts a ledger row with `balance_after_paise`.
- Updates `wallets.balance_paise`.
- Refuses to go negative unless the caller is allowed to (only refunds/adjustments use positive deltas; orders are validated before debit).

Every caller passes a stable reference. This is what makes retries and double-taps safe.

### Top-up lifecycle

```
pending ──proof submitted──> pending (utr + screenshot set)
   │                              │
   │                              ├─ approve_topup ─> paid  (wallet_apply + notification)
   │                              └─ reject_topup  ─> rejected (notification, no credit)
   └─ demo-confirm (demo mode) ─> paid
```

- `topup` creates the row before any money moves and returns the UPI link, VPA, payee name, QR URL and instructions.
- `submit_topup_proof` validates the UTR format, checks ownership and status, rejects a UTR already used by another `pending`/`paid` top-up, and stores the screenshot URL.
- `approve_topup` is restricted to `admin`/`ops`, locks the row, credits exactly once, marks `paid`, writes an audit row and notifies the customer.
- `reject_topup` stores a customer-visible note and notifies them.
- A partial unique index enforces UTR uniqueness among live top-ups only, so a rejected UTR can be corrected and resubmitted.

### Order lifecycle

```
start_recharge (RPC)                    recharge edge function
  lock wallet / verify TPIN             verify token + profile
  check limits/maintenance               claim provider submission (once)
  debit payable (after coupon)           call provider.pay(full order value)
  store order + ledger          ────────> success: finish_recharge(success)
                                           failure: finish_recharge(failure, refund payable)
                                           pending: record_provider_result(pending)
                                                    keep status = processing
status check (ZivPe 30s / Robotik 90s) ──> success / failed settles exactly once
ZivPe callback ──────────────────────────> re-verify check_status, settle once, HTTP 200
```

- `amount_paise` is always the full recharge value sent to the provider. A coupon reduces the wallet debit once via `meta.payable_amount_paise`; it is never credited back on success. Site-wide `cashback_percent_bps` is credited only after success and does **not** reduce the upfront debit. The two are mutually exclusive on a single order.
- `start_recharge` stores a stable idempotency key and an initial provider name. Before claiming submission, the `recharge` function records the routed provider (`set_recharge_provider`): Robotik for Vi/Jio mobile recharge only, ZivPe for every other live service, demo in demo mode. Replaying the same tap returns the existing order.
- `claim_recharge_provider` marks `provider_submitted_at` / `provider_order_id` atomically. Only the winning request calls the provider; replays and already-submitted orders never resubmit. Our order number is the provider idempotency key (Robotik `order_id`, ZivPe `api_order_id`).
- **Pending is never settled speculatively.** `pending`, timeouts, HTTP 5xx and ambiguous 409 duplicate responses keep the order `processing`. `claim_status_check` throttles status checks (ZivPe 30 seconds, Robotik 90 seconds); `record_provider_result` settles only on `success` or `failure` via `finish_recharge`. Failure refunds the discounted payable amount once; success credits cashback once. Settled orders ignore later provider results.
- Robotik adapter lives in `_shared/robotik.ts` and ZivPe in `_shared/zivpe.ts`, selected through `_shared/provider.ts`. Robotik handles recharge POST, status_check GET, balance check and error mapping. ZivPe handles mobile/DTH `recharges`, bill `bill_fetch` + `bill_pay` (`operator_code` + `param1`), `check_status` by our order number, `check_balance`, rupee conversion at the boundary, static IP header/parameter and token redaction. Both only store whitelisted provider fields on the order (`provider_ref`, `provider_recharge_id`, `provider_req_id`, `provider_payload`); commission and raw diagnostics are never exposed.
- `provider-callback` is ZivPe's public webhook. It looks up the order by `request_order_id`, verifies the callback's ZivPe `order_id` when one was stored, re-confirms final state via `check_status`, settles idempotently and always answers HTTP 200.
- `provider` edge function (staff `admin`/`ops` only) exposes `requery` for pending Robotik/ZivPe orders and `balance` for Robotik LAPU or ZivPe wallet balances. Admin Orders shows provider status/IDs and a provider-specific Requery button; Admin Catalog edits Robotik/ZivPe operator codes and biller ZivPe codes, and shows balance actions.
- The demo adapter remains available for non-live testing across all categories.

### Admin money actions

`refund_order`, `admin_adjust_wallet`, `approve_topup` and `reject_topup` all:

1. check `is_staff` with the right roles,
2. lock the affected row,
3. mutate through `wallet_apply`,
4. write `audit_log` with the actor and a note.

RLS blocks customers from writing `wallets`, `wallet_ledger`, `orders` or `topups` status columns directly.

---

## 4. Row-level security

- `profiles`, `wallets`, `wallet_ledger`, `orders`, `topups`, `notifications`, `support_tickets`, `support_messages`: customers read their own rows; staff read all.
- `categories`, `operators`, `circles`, `plans`, `billers`, `banners`, `public_settings`: world-readable when active; writes are staff-only.
- `content_pages`: `anon` can read active pages (login screen legal links); authenticated customers read active pages; `admin`/`ops` write.
- `app_settings`: authenticated staff read; only `admin` updates.
- `staff`: a user can read their own row; only `admin` manages rows.
- `audit_log`: staff read-only; inserts happen inside `SECURITY DEFINER` functions.
- Column grants are narrow (`grant update (full_name, phone) on profiles`), so even a permissive policy cannot let a customer change their status or referral code.

`is_staff(roles)` is `SECURITY DEFINER` with a fixed `search_path`, and execute is revoked from `anon`.

---

## 5. Mobile app structure

```
Root (app.rs)
├── boot(): settings → restore session → refresh → home/auth
├── routing stack (Vec<Screen>) + bottom navigation
├── App context: api, session, settings, wallet, categories, banners, unread
├── toast overlay
└── screens/
    ├── auth          email/password, signup, reset, legal links
    ├── home          hero, quick actions, services, banners, recent
    ├── service       operator/circle/plan or biller/amount + bill fetch
    ├── confirm       TPIN + coupon + exact summary
    ├── result        success/failure receipt
    ├── wallet        UPI top-up + proof upload + ledger
    ├── orders        list + detail
    ├── support       WhatsApp + tickets
    ├── profile       edit, referral, TPIN, legal links, logout
    ├── notifications inbox
    └── legal         content_pages renderer
```

- `api.rs` is the only network layer. It attaches the bearer token and maps errors to friendly messages (`SESSION_EXPIRED`, `OFFLINE`, validation).
- `ui.rs` is the design system: CSS custom properties, cards, buttons, animations, skeleton/spinner, bottom nav, status pills, icons. Light mode only, navy + emerald palette.
- `media.rs` bridges to JavaScript: it creates a file input, reads the picked file into `window.__rpPickFile`, and PUTs it to the presigned R2 URL. No image bytes pass through Rust or Supabase.
- Screens are `#[component]` functions so hooks are isolated per route. Repeated rows use loop-local clones because rsx iterators are `FnMut` and cannot move shared outer values into click handlers.

### Boot sequence

1. Render splash.
2. Load `public_settings` (name, tagline, UPI details, QR, limits, maintenance).
3. Read the stored session from `localStorage`.
4. If the access token is valid, call `get_my_profile`; on failure, refresh.
5. If refresh fails, clear the session and show Auth.
6. Load categories, wallet, banners and notification count in parallel.
7. Wait for a minimum splash time so the animation is not a flash.
8. Show Home (or Auth).

---

## 6. Admin structure

- `lib/supabase.ts` creates the browser client with the anon key and persists the session.
- `lib/auth.tsx` loads the `staff` row after login; `Protected` blocks non-staff; `canManage(role, area)` mirrors the database roles in the UI.
- `lib/media.ts` requests a presigned URL from `media`, PUTs the file, returns the public URL.
- `lib/functions.ts` calls staff-only edge functions (`provider`) with the current session token.
- Pages are plain React with local state and Supabase queries; no server cache layer is required at this scale.
- Every list is limited (100 rows) and searchable by the fields staff actually use (UTR, phone, order number, email).
- Top-ups show the screenshot inline before approval; approval is a single RPC and is audited.

---

## 7. Edge functions

| Function | Key behaviour |
| --- | --- |
| `recharge` | Rate-limits attempts, checks maintenance and limits, verifies TPIN, creates the order through `start_recharge`, records the routed provider, claims provider submission once, calls ZivPe/Robotik/demo, fetches/caches bills, settles via `record_provider_result`. `action: "status"` runs a throttled status check for the caller's pending order. Refuses enabled-category/operator/biller gaps before debit. |
| `provider` | Staff-only (`admin`/`ops`): `requery` runs the throttled status check for a pending Robotik/ZivPe order and returns the updated admin order; `balance` returns Robotik LAPU balances (with `operator_id`) or the ZivPe wallet balance (`provider: "zivpe"`). |
| `provider-callback` | Public ZivPe callback (no JWT pre-check): re-verifies via ZivPe `check_status`, settles/refunds once through `record_outcome`, audits the event and always replies HTTP 200. |
| `topup` | Creates pending top-ups, returns UPI details/QR, stores proof, serves status. Demo instant-credit requires `provider_mode = demo` and the explicit `ALLOW_DEMO_TOPUP=true` secret. |
| `support` | Creates tickets, appends messages, closes tickets. Customer sees staff replies through RLS. |
| `media` | Verifies the user, checks folder permission, signs a 15-minute PUT URL with `aws4fetch`, returns the public URL. Requires the five `R2_*` secrets. |

All functions return `{ ok: false, error }` JSON on failure with an appropriate HTTP status, and handle CORS preflight.

---

## 8. Extension points

- **Payment providers:** ZivPe covers every live service except Airtel/Vi/Jio mobile recharge, which uses Robotik. Operator codes live in `operators.provider_code` (Robotik) and `operators.zivpe_code` / `zivpe_code_low` / `zivpe_low_max_paise` (ZivPe); biller ZivPe codes live in `billers.provider_code`. The current ZivPe token enables 7 categories (`mobile`, `dth`, `datacard`, `broadband`, `postpaid`, `electricity`, `loan`); after ZivPe enables more services widen `ZIVPE_ENABLED_CATEGORIES` and add codes. Secrets: `ZIVPE_API_TOKEN`, optional `ZIVPE_STATIC_IP`/`ZIVPE_BASE_URL`/timeouts; `ROBOTIK_API_TOKEN`, optional `ROBOTIK_BASE_URL`/timeout. Both providers' IP allowlists require whitelisting Edge Function egress or a static-IP service/proxy.
- **Automatic UPI reconciliation:** a scheduled function could poll a payment gateway and call `approve_topup` with a service token; keep manual review as a fallback.
- **Push notifications:** the `notifications` table is the source of truth; add FCM and a device-token table, then send on insert.
- **Multi-language:** add a `language` column to `content_pages` and localise strings in `ui.rs`; the schema is intentionally text-first.
- **Web storefront:** the same Supabase API can back a marketing site; do not reuse staff roles for customers.

---

## 9. Testing strategy

- `pnpm test:db` applies every migration to PGlite and tests the money paths, RLS isolation, TPIN, coupon/cashback semantics, provider pending/settlement throttling, admin refund payable amounts and top-up idempotency. Run it after **every** SQL change.
- `pnpm test:provider` tests provider routing, the ZivPe and Robotik adapters, bill fetch/pay, status mapping, customer-safe failure copy and token redaction.
- `cargo check --target wasm32-unknown-unknown --features web` catches Rust and rsx type errors without an Android toolchain.
- `pnpm admin:build` runs TypeScript and Vite production build.
- Manual device tests are listed in [android-build.md](android-build.md#8-install-and-test-on-a-phone).

There is no browser E2E suite yet; the money invariants are tested at the database level, where they matter most.
