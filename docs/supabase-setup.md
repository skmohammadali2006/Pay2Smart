# Supabase setup — from zero to a working BetaPay backend

This guide assumes you have never created a Supabase project. It ends with:

- every migration in `supabase/migrations` applied,
- email/password auth configured for the app,
- the six edge functions deployed with their secrets,
- one staff admin who can sign in to the admin website,
- a quick end-to-end test of top-up and recharge.

Everything is done either in the **Supabase dashboard** or with the **Supabase CLI**. The CLI is strongly recommended because it applies the migration files in the right order and deploys multi-file edge functions in one command.

> **What you need:** a Supabase account (free tier is enough to start), a credit/debit card if you later add a custom SMTP provider, and about 20 minutes.

---

## 1. Create the project

1. Open <https://supabase.com/dashboard> and sign in (GitHub is fine).
2. Click **New project**.
3. Choose your organisation. If you do not have one, create one with any name (for example `BetaPay`).
4. Fill in:
   - **Name:** `betapay` (or `betapay-prod`)
   - **Database password:** click **Generate a password** and save it in your password manager. You will need it for `supabase link` and `db push`.
   - **Region:** `Mumbai (ap-south-1)` for Indian customers. This matters for latency and for keeping data in India.
   - **Plan:** Free to start. Upgrade to Pro before you handle real money (daily backups, no project pause).
5. Click **Create new project** and wait 1–3 minutes for provisioning.

### Save three values

Open **Project Settings → API** (newer dashboards: **Project Settings → API Keys**):

| Value | Used by | Secret? |
| --- | --- | --- |
| **Project URL** (`https://xxxx.supabase.co`) | mobile, admin, edge functions | no |
| **anon / publishable key** | mobile, admin | no (safe in a client) |
| **service_role / secret key** | edge functions only | **YES — never put it in the app or admin** |

Also note the **project ref** (the `xxxx` part of the URL). You need it for the CLI.

---

## 2. Install and link the Supabase CLI

### macOS / Linux (including a remote build box)

```bash
# with Homebrew
brew install supabase/tap/supabase

# or with npm (any OS)
npm install -g supabase

# or with the standalone installer
curl -fsSL https://supabase.com/install.sh | bash
```

Verify:

```bash
supabase --version
```

### Windows

Use WSL2 and follow the Linux instructions. Native Windows works but edge-function bundling and Docker are smoother under WSL.

### Log in and link

From the repository root (the folder containing `supabase/`):

```bash
supabase login
# opens a browser or prints a token URL; paste the token in the terminal

supabase link --project-ref YOUR_PROJECT_REF
# it asks for the database password you saved in step 1
```

If `supabase link` fails with a network/TLS error in Termux or a restricted container, do the migrations through the dashboard SQL editor instead (section 3B). Deploying edge functions still needs the CLI or the dashboard function editor.

---

## 3A. Apply the migrations with the CLI (recommended)

The migrations must run **in filename order**:

1. `20261212000100_schema.sql` — tables, constraints, indexes
2. `20261212000200_functions.sql` — money engine, auth trigger, RPCs, views
3. `20261212000300_rls.sql` — grants, RLS policies
4. `20261212000400_seed.sql` — catalogue, billers, legal pages, settings
5. `20261213000100_rebrand_pay2smart.sql` — historical Pay2Smart rebrand
6. `20261214000100_repair_customer_profiles.sql` — profile/wallet repair
7. `20261215000100_rebrand_pay2smart.sql` — historical second rebrand pass
8. `20261218000100_robotik_provider.sql` — Robotik order tracking, pending settlement RPCs, coupon/cashback fixes
9. `20261219000100_banner_customization.sql` — editable offer banner colours, eyebrow and image
10. `20261220000100_sanitize_provider_failure_reason.sql` — replaces stored provider plan diagnostics (e.g. “No active MyJio plan”) with safe customer copy
11. `20261221000100_catalogue_management.sql` — Coming soon flags and admin-only category deletion
12. `20261222000100_zivpe_provider.sql` — ZivPe provider codes for operators and billers, Data Card and Postpaid catalogue rows, bill-fetch cache, routed-provider override RPC
13. `20261223000100_zivpe_operator_amount_ranges.sql` — ZivPe operator amount-band mapping (e.g. Airtel low/high codes)
14. `20261223000200_zivpe_ncmc_category.sql` — ZivPe NCMC category wiring
15. `20261223000300_customer_phone.sql` — required customer phone, canonical +91 storage, normalization trigger and refreshed `admin_users` view
16. `20261223000400_category_badges.sql` — free-text service tile badges and the Mobile recharge “Upto 4% Cashback” default
17. `20261223112438_profiles_read_for_admin_users.sql` — allow active staff to read customer profiles for support and operations
18. `20261224000100_rebrand_betapay.sql` — rewrite existing Pay2Smart copy/settings/defaults to BetaPay

They are idempotent (`if not exists`, `create or replace`) and safe to re-run on a fresh project.

```bash
supabase db push
```

Review the list of migrations, type `y`, and wait. If you have never linked the database, `db push` may ask to repair the migration history — choose the option that applies all pending files.

Confirm:

```bash
supabase migration list
```

Every migration should show both a local and a remote timestamp.

### If you already ran something manually

`supabase db push` refuses to run when the remote history is out of sync. On a brand-new project the cleanest fix is:

```bash
supabase db reset --linked   # DESTROYS all remote data; only on a fresh project
```

Never run that against production after launch.

---

## 3B. Apply the migrations with the dashboard SQL editor (no CLI)

**Fastest path:** open `supabase/apply_all.sql`, copy the whole file into **SQL Editor → New query**, and click **Run**. It applies every migration in `supabase/migrations` in order, then backfills profiles and wallets for any Auth user created before the trigger existed. It is safe to re-run. Regenerate it with `node scripts/build-apply-all.mjs` after editing a migration.

To run the files individually instead:

1. Open **SQL Editor → New query**.
2. Open the first file in this repository: `supabase/migrations/20261212000100_schema.sql`.
3. Copy **all** of it, paste into the editor, click **Run** (or press `Ctrl/Cmd + Enter`).
4. Wait for “Success. No rows returned”. Some statements return a notice; that is fine.
5. Repeat with the other files **in order** (schema, functions, RLS, seed, all later migrations through `20261224000100_rebrand_betapay.sql`).
6. If a statement errors, stop and fix it before continuing. Common causes are a typo introduced while copying, or running the files out of order.
7. If an Auth user was created before the trigger existed, also run the backfill block at the end of `supabase/apply_all.sql` so that user gets a profile and wallet.

The seed file inserts the service catalogue, demo billers, six legal pages and the single `app_settings` row. Running it twice is safe.

### Verify in the dashboard

Open **Table Editor** and confirm these tables exist:

`staff`, `profiles`, `wallets`, `wallet_ledger`, `categories`, `operators`, `circles`, `plans`, `billers`, `bill_fetch_cache`, `orders`, `topups`, `coupons`, `coupon_redemptions`, `support_tickets`, `support_messages`, `notifications`, `banners`, `app_settings`, `content_pages`, `audit_log`.

Then run this query in the SQL editor:

```sql
select
  (select count(*) from public.categories) as categories,
  (select count(*) from public.billers) as billers,
  (select count(*) from public.content_pages) as pages,
  (select count(*) from public.app_settings) as settings_rows;
```

Expected: categories > 10, billers > 10, pages = 6, settings_rows = 1.

---

## 4. Configure Supabase Auth

Open **Authentication → Providers → Email**.

### For a smooth launch (recommended)

- **Enable Email provider:** ON.
- **Confirm email:** OFF while you are testing, and optionally in production if you accept the risk. With it off, `signUp` returns a session immediately and the app signs the customer in. With it on, the app shows a “check your inbox” message instead.
- **Secure email change:** ON.
- **Minimum password length:** 6 (the app enforces 6 too; 8 is safer).
- **Allow new users to sign up:** ON. The app also has a `signup_enabled` switch in admin settings, but that switch only hides the tab — it does **not** stop someone calling the Auth API directly. If you need a hard stop, turn sign-ups off here and create accounts manually.

### URLs

Open **Authentication → URL Configuration**.

- **Site URL:** your admin website origin, e.g. `https://admin.betapay.in`. Until the admin is deployed use `http://localhost:5173`.
- **Redirect URLs:** add every origin that may receive an email link:
  - `http://localhost:5173`
  - `https://admin.betapay.in`
  - your preview deployment domain (e.g. `https://betapay-admin-git-main.vercel.app`)

Password reset emails use these URLs. If a reset link says “redirect URL not allowed”, the origin is missing here.

### Email delivery (important for real customers)

Supabase’s built-in SMTP is rate-limited (a small number of messages per hour) and is meant for testing only. For production:

1. Create an account with a transactional email provider (Resend, Postmark, Amazon SES, Brevo…).
2. Verify your sending domain (SPF, DKIM, DMARC).
3. In Supabase open **Project Settings → Auth → SMTP Settings**, enable **Custom SMTP**, and enter host, port `587`, username, password, sender email and sender name.
4. Send a test password reset from the app. Check spam the first time.

You can also customise the email templates under **Authentication → Email Templates**. Keep `{{ .ConfirmationURL }}` intact.

### JWT expiry

**Authentication → Sessions → JWT expiry:** `3600` seconds is a good default. The mobile app stores the refresh token and silently refreshes an expired access token on launch. The admin website uses the Supabase JS client, which refreshes automatically.

---

## 5. Deploy the edge functions

There are six functions. They all verify the caller’s Supabase token **inside** the function (`admin.auth.getUser`), so the platform JWT pre-check is disabled in `supabase/config.toml`. That is intentional: it keeps CORS preflights simple and works with both legacy and asymmetric Supabase JWT signing keys.

| Function | Purpose |
| --- | --- |
| `recharge` | Create orders, verify TPIN, debit wallet, call ZivPe (every service) or Robotik (Airtel/Vi/Jio mobile) in live mode, fetch bills, settle/refund, and requery pending orders (`action: "status"`) |
| `provider` | Staff-only: requery a pending Robotik or ZivPe order and check Robotik LAPU / ZivPe wallet balances |
| `provider-callback` | Public ZivPe callback endpoint. Looks up the order by `request_order_id`, re-confirms with ZivPe `check_status`, settles idempotently and always replies HTTP 200 |
| `topup` | Create UPI top-up requests, accept UTR + screenshot proof, status |
| `support` | Create/reply/close support tickets |
| `media` | Presign Cloudflare R2 uploads for customers and staff |

### CLI deploy (recommended)

```bash
supabase functions deploy recharge
supabase functions deploy provider
supabase functions deploy provider-callback
supabase functions deploy topup
supabase functions deploy support
supabase functions deploy media
```

The CLI reads `supabase/config.toml`, where each function has `verify_jwt = false`, and bundles the `_shared/` imports automatically.

If a function fails to deploy with “entrypoint not found”, run the command from the repository root and confirm the path is `supabase/functions/<name>/index.ts`.

### Dashboard deploy (fallback)

1. Open **Edge Functions → Deploy a new function**.
2. Name it exactly `recharge`, `provider`, `provider-callback`, `topup`, `support` or `media`.
3. Paste the function’s `index.ts`.
4. The dashboard editor cannot import `../_shared/*` across files. For the dashboard path you must paste the shared helpers into the same file, or use the CLI. The CLI is much easier.
5. Turn **Verify JWT** off for each function (matches `config.toml`).

### Function secrets

Open **Edge Functions → Secrets** (or use the CLI). Add:

```bash
supabase secrets set \
  R2_ACCOUNT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \
  R2_ACCESS_KEY_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \
  R2_SECRET_ACCESS_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \
  R2_BUCKET=betapay-media \
  R2_PUBLIC_BASE_URL=https://media.betapay.in
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by the platform. Do not paste the service-role key anywhere else.

Optional secrets:

| Secret | Default | Meaning |
| --- | --- | --- |
| `R2_ENDPOINT` | `https://<account>.r2.cloudflarestorage.com` | Only needed for a custom S3 endpoint |
| `ZIVPE_API_TOKEN` | empty | **Required for live mode.** 48-character ZivPe partner token; server-side secret only, never in the app, admin, repo or chat |
| `ZIVPE_BASE_URL` | `https://zivpe.in/api/api_service` | Optional ZivPe API base URL |
| `ZIVPE_STATIC_IP` | empty | Optional; sent as `X-Static-IP` header and `static_ip` parameter when Static IP Service is active on the ZivPe account |
| `ZIVPE_ENABLED_CATEGORIES` | `mobile,dth,datacard,broadband,postpaid,electricity,loan` | Optional comma list of ZivPe-enabled category IDs. Widen it only after ZivPe support enables those services on the token |
| `ZIVPE_TIMEOUT_MS` | `30000` recharges / `90000` bills | Optional override (5–120 seconds) |
| `ZIVPE_BILL_TIMEOUT_MS` | `90000` | Optional bill-fetch timeout (5–120 seconds) |
| `ROBOTIK_API_TOKEN` | empty | **Required for live Airtel, Vi and Jio mobile recharge.** Robotik (robo.pers.in) API token; set only in Supabase secrets, never in the app or admin |
| `ROBOTIK_BASE_URL` | `https://robo.pers.in` | Optional Robotik base URL |
| `ROBOTIK_TIMEOUT_MS` | `30000` | Optional Robotik request timeout (5–60 seconds) |
| `DEMO_FAIL_ACCOUNT_SUFFIX` | `0000` | Demo mode: accounts ending in this fail so refunds can be tested |
| `DEMO_FORCE_FAIL` | unset | Set to `1` to force every demo payment to fail |
| `ALLOW_DEMO_TOPUP` | unset (disabled) | Set explicitly to `true` only on a test project to enable instant demo wallet credits |

> **IP allowlists:** Both providers can restrict calls by server IP. Supabase Edge Functions do not have static egress IPs by default. For ZivPe, either whitelist all Edge Function egress IPs in ZivPe Service → API Service or buy ZivPe Static IP Service and set `ZIVPE_STATIC_IP`. For Robotik, disable the token allowlist or route through a static-IP proxy. A 403 is surfaced in the order audit log and admin balance dialog.

List what is set:

```bash
supabase secrets list
```

After changing a secret, redeploy is **not** required; functions read secrets at invocation time. Restarting is only needed if you changed function code.

### Test that the functions are alive

```bash
curl -i -X POST "https://YOUR-PROJECT.supabase.co/functions/v1/topup" \
  -H "Authorization: Bearer YOUR_USER_ACCESS_TOKEN" \
  -H "apikey: YOUR_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"action":"status","topup_id":"00000000-0000-0000-0000-000000000000"}'
```

You should get a JSON error such as `{"ok":false,"error":"Top-up not found."}` (HTTP 404), not a 401 or a CORS failure. A 401 with `SESSION_EXPIRED` means the token is wrong; a 404 with `Top-up not found` means auth and routing work.

---

## 6. Create the first staff admin

Staff are normal Supabase Auth users with a row in `public.staff`. Customers are Auth users with a row in `public.profiles`. The two are separate: a staff user does not need a customer profile and should not use the mobile app with that account.

### 6.1 Create the Auth user

1. Open **Authentication → Users → Add user → Create new user**.
2. Email: `you@yourdomain.com`
3. Password: a long password; save it.
4. Tick **Auto Confirm User** (otherwise the account cannot sign in until the email is confirmed).
5. Click **Create user**.

Copy the user’s UUID from the list.

### 6.2 Grant the admin role

Open **SQL Editor** and run (replace the email):

```sql
insert into public.staff (user_id, email, full_name, role, is_active)
select id, email, 'Owner', 'admin', true
from auth.users
where lower(email) = lower('you@yourdomain.com')
on conflict (user_id) do update
  set role = 'admin', is_active = true, email = excluded.email;

select user_id, email, role, is_active from public.staff;
```

Roles:

- `admin` — everything, including settings and staff.
- `ops` — orders, refunds, top-ups, catalogue, content, support; cannot change settings or staff.
- `support` — support tickets only.

Add teammates the same way with `role = 'ops'` or `'support'`.

### 6.3 Sign in to the admin

```bash
pnpm install
pnpm admin:dev
```

Open <http://localhost:5173>, sign in with the staff email/password. If you see “This account is not a BetaPay staff member”, the `staff` insert failed or `is_active` is false. Re-run the query in 6.2.

---

## 7. Point the apps at the project

Edit the repository-root `.env`:

```bash
PAY2SMART_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
PAY2SMART_SUPABASE_ANON_KEY=YOUR-ANON-KEY
PAY2SMART_FUNCTIONS_URL=https://YOUR-PROJECT.supabase.co/functions/v1
```

Edit `apps/admin/.env.local`:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY
# optional; defaults to <VITE_SUPABASE_URL>/functions/v1
VITE_FUNCTIONS_URL=https://YOUR-PROJECT.supabase.co/functions/v1
```

The Rust build script reads the root `.env` at compile time, so **rebuild the app after changing it**. The admin reads `.env.local` at build/dev time. Restart `pnpm admin:dev` after editing.

---

## 8. First end-to-end test

### 8.1 Create a customer

In the mobile app (or in **Authentication → Users** with auto-confirm), sign up with a real email and a password of 6+ characters. If email confirmation is ON, confirm via the inbox link first.

Check the SQL editor:

```sql
select p.email, p.full_name, p.referral_code, w.balance_paise
from public.profiles p
join public.wallets w on w.user_id = p.id
order by p.created_at desc
limit 5;
```

The trigger should have created both the profile and a zero-balance wallet.

### 8.2 Set a TPIN

In the app: **Profile → Payment TPIN → Create TPIN**. Choose four digits you will remember. The app stores only a bcrypt hash.

### 8.3 Add money

1. Sign in as the customer, open **Wallet**, enter `₹100`, tap **Continue to pay**.
2. The app shows the UPI ID, payee name and QR from `app_settings`. Until you upload a QR in admin settings, it shows a placeholder. The UPI ID is enough to test.
3. Pay ₹100 from any UPI app to that VPA. **In production this must be your real business VPA.** For a first test, pay ₹1 or use your own account.
4. In the app, submit the 12-digit UTR and a screenshot.
5. In the admin, open **Top-ups**, check the screenshot and UTR against your bank statement, then **Approve**.
6. Refresh the app wallet: the balance should increase by exactly ₹100. The ledger shows a `topup` entry.

If the screenshot upload fails, fix Cloudflare R2 first ([docs/cloudflare-r2-setup.md](docs/cloudflare-r2-setup.md)). You can still submit a UTR with no screenshot if the app allows it (older builds), but the current build requires both.

### 8.4 Make a recharge

1. Home → Mobile → enter a 10-digit number → choose an operator and circle → pick a plan.
2. Confirm: enter the TPIN. A coupon reduces the amount debited from your wallet immediately; site-wide cashback is credited only after success and does not reduce the upfront debit.
3. In demo mode the payment succeeds instantly and the wallet is debited. In live mode the full recharge/bill value (before coupon discount) is sent to ZivPe, except Airtel, Vi and Jio mobile recharge which go to Robotik. A `pending` response keeps the order `processing`; never resubmit it with a new order ID. Refresh status in the app, wait for the ZivPe callback, or requery from Admin → Orders; pending orders are settled only by status check/callback (throttled to one check per 30 seconds for ZivPe and 90 seconds for Robotik).
4. To test a refund, use a demo account ending in `0000` (e.g. `9000000000`) or set `DEMO_FORCE_FAIL=1`. The order fails and the wallet is refunded in full; the ledger shows a `refund` entry.

---

## 9. Switching from demo to live payments (ZivPe + Robotik)

Live routing is fixed in the edge functions:

- **Robotik / LAPU** — Airtel, Vi and Jio **mobile prepaid recharge**. Airtel operator ID is `1`, Jio is `3`, and Vi is `4`, based on successful production transaction history. An optional per-operator `robotik_lapu_id` selects a specific LAPU; the API sends it only when configured.
- **ZivPe** — BSNL/MTNL mobile recharge, DTH, Data Card, Broadband, Postpaid, Electricity, Loan Repayment and other enabled services.

1. Apply all migrations, including the latest `20261223000400_category_badges.sql` (and `20261223000300_customer_phone.sql` for phone sign-in). Never skip the latest migration files when live orders already exist.
2. Set both provider secrets in Supabase (never paste them into chat or commit them):

```bash
supabase secrets set ZIVPE_API_TOKEN=your-zivpe-token ROBOTIK_API_TOKEN=your-robotik-token
# optional: ZIVPE_STATIC_IP=100.112.114.17
# optional: ZIVPE_ENABLED_CATEGORIES=mobile,dth,datacard,broadband,postpaid,electricity,loan
```

3. **ZivPe server IP:** open ZivPe Service → API Service → Set IP & Callback. Whitelist the Supabase Edge Function egress IPs, or activate ZivPe Static IP Service and send that IP with every request by setting `ZIVPE_STATIC_IP`. Until this is done ZivPe answers 401/403 or “IP not whitelisted”.
4. **ZivPe callback:** register this URL in the ZivPe portal:

   `https://YOUR-PROJECT.supabase.co/functions/v1/provider-callback`

   The handler is public (verify JWT off), looks up the order by `request_order_id` (our `order_no`), ignores duplicates and re-confirms the final status with ZivPe `check_status` before settling. It always replies HTTP 200.
5. **ZivPe enabled services:** the current token has only 7 of 26 services enabled (Mobile Recharge, DTH, Data Card, Broadband, Postpaid, Electricity, Loan Repayment). Other categories are rejected before any wallet debit with a clear “not available right now” message; calls to ZivPe for a disabled service return HTTP 403 `SERVICE_NOT_ALLOWED`. Ask ZivPe support to activate more services, then update `ZIVPE_ENABLED_CATEGORIES` (and biller/operator codes) as needed.
6. **Operator mapping:** Admin → Services & plans → Operators. Airtel mobile uses Robotik operator ID `1`; Jio uses `3`; Vi uses `4`. Each operator must be enabled on the Robotik account. Do not store the Robotik LAPU PIN in the BetaPay customer app or Supabase secrets unless Robotik explicitly documents an API parameter for it. Balance availability confirms only the balance endpoint, not recharge authorization. For Airtel, use the latest provider audit diagnostic: Order #21 returned `This Airtel account requires a fresh Play Integrity token and request hash. No recharge was submitted.` Robotik must confirm whether that token/hash is generated by its hosted Airtel automation or must be supplied by the merchant's Android app. Do not guess request fields. BSNL uses ZivPe code `7`. DTH uses ZivPe codes `8`–`12`. Codes live in `operators.zivpe_code`, `zivpe_code_low` and `zivpe_low_max_paise`. If Robotik returns “No active MyJio plan”, buy or renew that operator plan in the Robotik portal; the customer is auto-refunded with safe copy and no raw diagnostics are stored on the receipt.
7. **Biller mapping:** Admin → Services & plans → Billers. Each biller needs a ZivPe `operator_code` (`billers.provider_code`) from the ZivPe Operator Codes list / `bill_operators`. Seeded examples include Electricity (`510`, `550`, `507`…), Broadband (`40`, `30`, `153`), Loan Repayment (`1184`, `849`…) and the new Postpaid/Data Card rows. A blank code rejects live payments for that biller before debit. Bill fetch stores the fetched customer name server-side in `bill_fetch_cache` so `bill_pay` receives `customer_name` without trusting the app.
8. Redeploy all changed functions:

```bash
supabase functions deploy recharge provider provider-callback topup support media
```

9. Open **Admin → Settings → Payment provider**, choose **Live aggregator** and save. Use the **ZivPe balance** button in Admin → Operators to verify the shared wallet, and the **Balance** button on an operator row for Robotik LAPU balances (wallet only, not operator-plan status).
10. Do a small real test with an **enabled** service (for example Airtel mobile or a supported biller) and verify success/pending/failure settlement. Use **Admin → Orders → Requery ZivPe / Requery Robotik** for pending orders (ZivPe throttle 30s, Robotik 90s); wait for the callback if one arrives. A manual refund is blocked while a submitted order is still pending; failed orders are refunded automatically to the discounted payable. Retest Jio/Vi after the Robotik operator plan is active.

Top-ups stay manual (UPI + UTR + screenshot) regardless of provider mode. That is a product decision, not a limitation: it avoids a payment-gateway merchant account and chargebacks.

---

## 10. Operations checklist

- **Backups:** Free projects have limited backups; Pro adds daily backups and point-in-time recovery. Enable PITR before handling meaningful balances.
- **Pausing:** Free projects pause after inactivity. Pro does not.
- **Rotating keys:** If the anon key leaks, rotate it in **Project Settings → API**, update `.env` / `.env.local`, rebuild the app and redeploy the admin. If the service-role key leaks, rotate it immediately and redeploy functions (they read the injected value, so no code change).
- **Deleting a customer:** Delete the Auth user; cascades remove the profile, wallet, orders… Review `audit_log` first.
- **Changing UPI details:** Admin → Settings. There is no app release needed.
- **Legal pages:** Admin → Content → Legal pages. Six pages are seeded: privacy, terms, about, refunds, contact, faq.
- **Support:** Admin → Support replies in the ticket thread; the customer sees it in the app.

---

## 11. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| App says “not connected to Supabase” | `.env` missing or empty, or app not rebuilt | Fill root `.env`, rebuild the app |
| `permission denied for table profiles` | migrations applied out of order, or RLS file not run | Re-run `20261212000300_rls.sql`, then check `select * from pg_policies where schemaname='public'` |
| `function public.get_my_profile() does not exist` | functions migration not applied | Run `20261212000200_functions.sql` |
| Sign-up returns “User already registered” | email exists, possibly unconfirmed | Sign in instead, or delete the user in Auth and retry |
| Sign-in returns “Email not confirmed” | confirmations are ON | Confirm the email, or turn confirmations off in Auth settings |
| Reset email never arrives | built-in SMTP rate limit or spam filtering | Configure custom SMTP; check spam; check Auth logs |
| Edge function returns 401 `SESSION_EXPIRED` | access token expired or wrong project | Sign in again; confirm the anon key and URL belong to the same project |
| Live recharge says "not enabled for live payments" | `operators.zivpe_code` / `operators.provider_code` or `billers.provider_code` is blank | Set the routed provider code in Admin → Services & plans → Operators / Billers |
| Live recharge says "not configured yet" / `PROVIDER_NOT_CONFIGURED` | Missing `ZIVPE_API_TOKEN` or `ROBOTIK_API_TOKEN` | Set the secret, then check `supabase secrets list` |
| ZivPe returns 403 `SERVICE_NOT_ALLOWED` | The service is not enabled on the ZivPe token | Ask ZivPe support to activate it, then add the category to `ZIVPE_ENABLED_CATEGORIES` |
| ZivPe says “IP not whitelisted” / balance check returns 403 | Supabase egress IP is not allowed | Whitelist it in ZivPe API Service or activate Static IP Service and set `ZIVPE_STATIC_IP` |
| ZivPe bill fetch/pay fails for a biller | Wrong or missing `provider_code`/`param1` mapping | Use the exact `operator_code` from ZivPe `bill_operators` / Operator Codes CSV and check the biller’s required field |
| ZivPe callback missed / order stays pending | Callback URL not saved or IP blocked; poller absent | Register `.../functions/v1/provider-callback`, confirm the order’s IP allowlist, or requery from Admin → Orders |
| Pending order requery says throttled | ZivPe allows one check per 30s; Robotik per 90s | Wait for the countdown; pending orders are never refunded or resubmitted |
| Robotik says “No active MyJio plan” / “Buy or renew this operator plan” | The LAPU/MyJio operator plan on the Robotik account is inactive or expired, or operator ID `16` is not active for Jio | Buy/renew the operator plan in the Robotik/LAPU portal. No operator API call is made and the customer is auto-refunded; the receipt shows a safe “temporarily unavailable” message. A LAPU balance is separate from the operator plan status |
| Robotik returns 403 / audit says IP allowlist blocked | token IP allowlist rejects Supabase egress | Disable the allowlist for the token or use a static-IP proxy |
| App is signed in but top-up says `Account not found. Please sign in again.` | the deployed edge functions are older than the database and read `profiles` with a key/query that RLS hides | Redeploy all six functions (section 5): `supabase functions deploy recharge provider provider-callback topup support media` |
| `public_settings` returns `permission denied for table app_settings` | the rename migration was not applied (or an earlier full-setup script rolled back) | Run the rebrand/repair SQL from `supabase/apply_all.sql` |
| Top-up approve fails `NOT_ALLOWED` | staff row missing/inactive or wrong role | Check `public.staff`; only `admin`/`ops` can approve |
| Upload fails `MEDIA_NOT_CONFIGURED` | R2 secrets missing in function secrets | Add all five `R2_*` secrets |
| Upload fails `Cloudflare R2 rejected (403)` | bad R2 keys or CORS | Recheck token permissions and CORS rules |
| Public image URL 404 | bucket is not public or `R2_PUBLIC_BASE_URL` is wrong | Enable public access / connect the custom domain |
| Admin signs in but every table is empty | RLS is hiding rows because the user is not staff | Insert the `staff` row (section 6.2) |
| `db push` says remote history is out of sync | manual SQL was run before linking | On a fresh project: `supabase db reset --linked`; otherwise repair the migration table carefully |

Useful SQL for checking state:

```sql
-- current roles and RLS
select tablename, policyname, roles, cmd from pg_policies
where schemaname = 'public' order by tablename;

-- staff
select s.email, s.role, s.is_active from public.staff s;

-- recent audits
select created_at, actor_email, action, entity, entity_id
from public.audit_log order by id desc limit 20;

-- pending top-ups with proof
select topup_no, amount_paise, utr, screenshot_url, utr_submitted_at
from public.topups where status = 'pending' order by created_at;
```

Function logs live in **Edge Functions → (function) → Logs**. Auth events live in **Authentication → Logs**.
