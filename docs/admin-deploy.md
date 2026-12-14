# Admin website deployment

The admin console is a static React 19 + Vite 6 + Tailwind 4 single-page app. It talks to Supabase directly with the **anon** key, and row-level security plus the `staff` table decide what each person can see and do. There is no server to run.

This guide covers:

1. local development,
2. production builds,
3. Vercel, Netlify and Cloudflare Pages,
4. environment variables,
5. Supabase Auth URLs for password resets,
6. a post-deploy checklist,
7. security rules.

> Complete [docs/supabase-setup.md](supabase-setup.md) first, including creating a staff admin.

---

## 1. Local development

```bash
# from the repository root
pnpm install
cp apps/admin/.env.example apps/admin/.env.local
```

Edit `apps/admin/.env.local`:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY
VITE_FUNCTIONS_URL=https://YOUR-PROJECT.supabase.co/functions/v1
```

`VITE_FUNCTIONS_URL` is optional; when omitted the app uses `<VITE_SUPABASE_URL>/functions/v1`. Setting it explicitly is useful when you run functions through a custom domain or a local Supabase stack.

Start:

```bash
pnpm admin:dev
# http://localhost:5173
```

Sign in with the staff account from the Supabase guide. If the app loads but says “not a Pay2Smart staff member”, the `public.staff` row is missing or inactive.

### Production build locally

```bash
pnpm admin:build     # tsc -b && vite build
pnpm --dir apps/admin preview
```

Output: `apps/admin/dist/`. You can upload this folder to any static host.

---

## 2. Environment variables

| Variable | Required | Where to get it |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | yes | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | yes | Supabase → Project Settings → API → anon/publishable key |
| `VITE_FUNCTIONS_URL` | no | `https://<project>.supabase.co/functions/v1` |

Rules:

- Every `VITE_` variable is compiled into the JavaScript bundle and is public. **Never** add the service-role key, database password, R2 secret or any provider secret here.
- Vite reads `.env.local` on the dev server and at build time. After changing variables locally, restart `pnpm admin:dev`.
- On a hosting provider, add the variables in the dashboard and **redeploy**. Changing them does not affect an existing build.

---

## 3. Vercel

1. Push the repository to GitHub/GitLab/Bitbucket.
2. In Vercel click **Add New → Project** and import the repository.
3. Configure the project:
   - **Root Directory:** `apps/admin`
   - **Framework Preset:** Vite
   - **Build Command:** `pnpm build`
   - **Output Directory:** `dist`
   - **Install Command:** leave default. Vercel detects the pnpm workspace at the repository root and installs there.
4. Expand **Environment Variables** and add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and optionally `VITE_FUNCTIONS_URL` for **Production**, **Preview** and **Development**.
5. Click **Deploy**.
6. The included `apps/admin/vercel.json` rewrites unknown paths to `index.html`, so React Router deep links work.

If the build cannot find `pnpm`, set:

- **Install Command:** `cd ../.. && pnpm install --frozen-lockfile`
- **Build Command:** `cd ../.. && pnpm --filter pay2smart-admin build`

(The “Include source files outside of the Root Directory” setting must be enabled for a monorepo.)

---

## 4. Netlify

1. **Add new site → Import an existing project** and pick the repository.
2. Settings:
   - **Base directory:** `apps/admin`
   - **Build command:** `pnpm build`
   - **Publish directory:** `apps/admin/dist`
3. Add the environment variables under **Site configuration → Environment variables**.
4. Deploy.

`apps/admin/public/_redirects` contains:

```
/*  /index.html  200
```

Netlify copies it into `dist/`, giving SPA deep-link support.

For a monorepo install, set the build command to `cd ../.. && pnpm install && pnpm --filter pay2smart-admin build` if Netlify’s automatic workspace detection fails.

---

## 5. Cloudflare Pages

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
2. Choose the repository.
3. Build settings:
   - **Framework preset:** Vite
   - **Root directory:** `apps/admin`
   - **Build command:** `pnpm build`
   - **Build output directory:** `dist`
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as **Production** and **Preview** environment variables.
5. Save and deploy.
6. `_redirects` is already in `public/`, so Cloudflare Pages serves `index.html` for client-side routes.

Cloudflare Pages also gives you a free `*.pages.dev` domain. Add a custom domain under **Custom domains** once DNS is on Cloudflare.

---

## 6. Point Supabase Auth at the deployed admin

Password reset links and email confirmation links must be allowed to return to your admin origin.

1. Open **Supabase → Authentication → URL Configuration**.
2. Set **Site URL** to the production admin origin, e.g. `https://admin.pay2smart.in`.
3. Add to **Redirect URLs**:
   - `https://admin.pay2smart.in`
   - every preview domain you use (Vercel preview URLs change per deployment; add the stable branch alias or a wildcard where the provider supports it)
   - `http://localhost:5173` for local development
4. Save.

If a reset link opens a page saying the redirect is not allowed, the origin is missing here.

---

## 7. Post-deploy checklist

- [ ] The login page loads over HTTPS.
- [ ] A staff `admin` can sign in.
- [ ] A `support` account can sign in and sees only Support (and cannot open Settings).
- [ ] Dashboard metrics load (orders, top-ups, wallet totals).
- [ ] Top-ups show UTR, screenshot thumbnail and “View” link.
- [ ] Approving a test top-up credits the customer wallet once.
- [ ] Settings → UPI QR upload succeeds (R2 secrets are set).
- [ ] Content → Legal pages lists privacy, terms, about, refunds, contact, faq.
- [ ] Editing a legal page is visible in the app on its next open.
- [ ] A deep link such as `/topups` works after a hard refresh (SPA rewrite is active).
- [ ] Password reset from the login page sends an email that returns to this domain.
- [ ] Browser console has no CORS errors against `*.supabase.co`.

---

## 8. Security rules

- The admin bundle contains only the anon key. RLS and `is_staff()` enforce access. Do not “fix” a permission error by using the service-role key in the browser.
- Staff access is revoked by setting `public.staff.is_active = false`; the next page load loses access. Deleting the Auth user also removes the staff row (cascade).
- Money actions (`approve_topup`, `reject_topup`, `refund_order`, `admin_adjust_wallet`) are `SECURITY DEFINER` functions that independently check the caller’s staff role and write to `audit_log`.
- Use HTTPS only. Do not host the admin on a shared domain with untrusted content.
- Protect the repository and hosting account with 2FA. A compromised admin account can approve fraudulent top-ups.
- Rotate the anon key if you believe it has been abused; it is public by design, but rotating invalidates old builds until you redeploy.
- Consider restricting the admin deployment with Cloudflare Access or Vercel password protection until launch.

---

## 9. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Blank page after deploy, console 404 on assets | Output directory is wrong; set it to `dist` |
| Deep link 404 on refresh | `vercel.json` / `_redirects` missing, or the host is not using it |
| `Invalid API key` | `VITE_SUPABASE_ANON_KEY` is wrong or belongs to another project; redeploy after fixing |
| “This account is not a Pay2Smart staff member” | Insert/activate the `public.staff` row |
| “Account not found. Please sign in again.” on top-up or recharge | redeploy `recharge topup support media`; the live functions are older than the schema |
| Every table is empty | RLS is working; the signed-in user is not staff |
| QR/banner upload fails with 404 | Edge function `media` is not deployed, or `VITE_FUNCTIONS_URL` is wrong |
| QR/banner upload fails with `MEDIA_NOT_CONFIGURED` | Add the five `R2_*` secrets in Supabase |
| Upload fails with a CORS error | Add `PUT` + `Content-Type` to the R2 CORS policy |
| Password reset link says redirect not allowed | Add the deployed origin to Supabase redirect URLs |
| Build fails on `tsc` | Run `pnpm install` at the repository root; do not install only inside `apps/admin` |
