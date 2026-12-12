# Cloudflare R2 setup — image storage for RechargePay

RechargePay stores all customer and content images in **Cloudflare R2**:

- top-up payment screenshots (customers),
- support attachments (customers),
- home banner images,
- the UPI QR code,
- legal/content images,
- future staff uploads.

The apps never send image bytes through Supabase. They ask the `media` edge function for a **short-lived presigned PUT URL** (15 minutes), upload straight to R2, and save the resulting public URL in Postgres. R2 has no egress fees, which is why it is a good fit for screenshots.

This guide creates the bucket, the API token, the public domain, the CORS rules and the five Supabase secrets. It takes about 15 minutes.

---

## 1. Create a Cloudflare account and enable R2

1. Sign up or sign in at <https://dash.cloudflare.com>.
2. In the left sidebar open **R2 Object Storage**.
3. If prompted, click **Purchase R2** / **Enable R2**. The free tier includes 10 GB storage and generous operations; you still need a payment method on file in most regions, but you are not charged within the free allowance.
4. Open **R2 → Overview**.

You need your **Account ID**. It is shown on the R2 overview page, and also in the dashboard URL (`dash.cloudflare.com/<account-id>/r2`). Save it.

---

## 2. Create the bucket

1. Click **Create bucket**.
2. **Bucket name:** `rechargepay-media` (lowercase, no spaces). If the name is taken globally you can use `rechargepay-media-prod`; just remember to set `R2_BUCKET` to the same value.
3. **Location:** choose **Automatic** or a nearby region (Asia-Pacific) if offered. RechargePay customers are in India; latency for image uploads is not critical.
4. **Default storage class:** Standard.
5. Click **Create bucket**.

Inside the bucket you will see folders appear automatically as uploads arrive:

```
topups/<user-id>/...
support/<user-id>/...
banners/<staff-id>/...
qr/<staff-id>/...
content/<staff-id>/...
site/<staff-id>/...
```

The `media` function creates these keys; you do not need to pre-create them.

---

## 3. Create an R2 API token

1. Open **R2 → Manage R2 API Tokens** (or **My Profile → API Tokens** in some dashboard versions).
2. Click **Create API token**.
3. **Token name:** `rechargepay-supabase`.
4. **Permissions:** **Object Read & Write**.
5. **Specify bucket(s):** select `rechargepay-media` only. Do not grant access to all buckets.
6. **TTL:** forever (or 1 year with a rotation reminder).
7. **Client IP address filtering:** leave empty unless your Supabase functions have static egress IPs (they do not by default).
8. Click **Create API token**.

Copy and save immediately (the secret is shown once):

| Value | Goes into |
| --- | --- |
| Access Key ID | `R2_ACCESS_KEY_ID` |
| Secret Access Key | `R2_SECRET_ACCESS_KEY` |
| Endpoint `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` | not needed unless you set `R2_ENDPOINT` |

The endpoint is also visible on the token page. The `media` function builds it from `R2_ACCOUNT_ID` by default.

> Treat the Secret Access Key like a password. If it leaks, delete the token in Cloudflare and create a new one, then update the Supabase secret.

---

## 4. Make the bucket publicly readable

Customers must be able to see their own screenshot URL and the app must show banners and the QR. There are two options.

### Option A — Custom domain (recommended for production)

Use a domain you control, e.g. `media.rechargepay.in`.

1. Add your domain to Cloudflare (if it is not already) and make sure its nameservers point to Cloudflare.
2. Open **R2 → rechargepay-media → Settings → Public access → Custom Domains**.
3. Click **Connect domain**, enter `media.rechargepay.in`, and continue.
4. Cloudflare creates the DNS record automatically. Wait for the status **Active** (usually under a minute).
5. Test: open `https://media.rechargepay.in/` — a 404/`Not Found` from R2 is expected until a file exists. A DNS or TLS error means the domain is not connected yet.

Set:

```bash
R2_PUBLIC_BASE_URL=https://media.rechargepay.in
```

### Option B — r2.dev development URL (testing only)

1. Open **R2 → rechargepay-media → Settings → Public access → R2.dev subdomain**.
2. Click **Allow Access**.
3. Copy the URL, e.g. `https://pub-1a2b3c4d5e6f.r2.dev`.

Set:

```bash
R2_PUBLIC_BASE_URL=https://pub-1a2b3c4d5e6f.r2.dev
```

Cloudflare rate-limits `r2.dev` and explicitly does not recommend it for production. Use a custom domain before launch.

> **Do not make the bucket public by disabling auth on the S3 endpoint.** Use the Custom Domain / r2.dev switch only.

---

## 5. Configure CORS

Browser uploads (the admin website) and WebView uploads (the Android app) send an `Origin` header. R2 must answer the preflight and allow `PUT` with `Content-Type`.

1. Open **R2 → rechargepay-media → Settings → CORS Policy**.
2. Click **Edit CORS policy** and paste:

```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length", "If-None-Match", "Cache-Control", "x-amz-*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

3. Save.

Why `"*"`? The Android WebView origin is not stable across devices and Dioxus versions (it may be `http://localhost`, `https://localhost` or a custom scheme). Presigned URLs are already scoped to one object, one method and 15 minutes, so a wildcard origin does not let strangers upload. If you prefer to lock it down, replace `"*"` with explicit origins:

```json
"AllowedOrigins": [
  "https://admin.rechargepay.in",
  "http://localhost:5173",
  "https://localhost"
]
```

If uploads fail with a browser CORS error, put `"*"` back while debugging. CORS changes can take a minute to propagate; retry after a hard refresh.

> The presigned URL itself contains the signature. Do **not** add `Authorization` to the `PUT` request from the browser — the `media` function signs the URL with `X-Amz-Signature`, and adding a different Authorization header causes `SignatureDoesNotMatch` (403).

---

## 6. Add the secrets to Supabase

You need five values:

| Secret | Example |
| --- | --- |
| `R2_ACCOUNT_ID` | `9f1c2d3e4b5a6f7g8h9i0j` |
| `R2_ACCESS_KEY_ID` | `a1b2c3d4e5f6...` |
| `R2_SECRET_ACCESS_KEY` | `XyZ...` (long) |
| `R2_BUCKET` | `rechargepay-media` |
| `R2_PUBLIC_BASE_URL` | `https://media.rechargepay.in` |

With the Supabase CLI, from the repository root:

```bash
supabase secrets set \
  R2_ACCOUNT_ID=... \
  R2_ACCESS_KEY_ID=... \
  R2_SECRET_ACCESS_KEY=... \
  R2_BUCKET=rechargepay-media \
  R2_PUBLIC_BASE_URL=https://media.rechargepay.in
```

Or set them one by one in **Supabase Dashboard → Edge Functions → Secrets**.

Verify:

```bash
supabase secrets list
```

You should see all five names (values are hidden). No redeploy is needed after setting secrets.

---

## 7. Test an upload

### From the admin (fastest)

1. Sign in to the admin as an admin or ops user.
2. Open **Settings → Wallet & top-ups → UPI QR code**.
3. Upload a PNG/JPG QR.
4. The image should appear immediately and the page should say “QR code updated”.

What happened:

1. Admin called `POST /functions/v1/media` with `{ action: "sign", content_type, file_name, folder: "qr" }`.
2. The function verified the staff token, checked the folder permission, signed a PUT URL with `aws4fetch`, and returned `upload_url` + `public_url`.
3. The browser PUT the file to R2.
4. The admin saved `public_url` into `app_settings.upi_qr_url`.

Check the object in **R2 → rechargepay-media → qr/**. Open the public URL in a new tab — it should display the image.

### From the customer app

1. Wallet → create a top-up → submit a UTR and choose a screenshot.
2. Watch **Supabase → Edge Functions → media → Logs** and **R2 → topups/**.
3. The top-up row now has `screenshot_url`; the admin Top-ups page shows a thumbnail.

### Manual API test

```bash
# 1. get an access token (replace values)
TOKEN=$(curl -s -X POST "https://YOUR-PROJECT.supabase.co/auth/v1/token?grant_type=password" \
  -H "apikey: YOUR_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"your-password"}' | jq -r .access_token)

# 2. ask for a signed URL
curl -s -X POST "https://YOUR-PROJECT.supabase.co/functions/v1/media" \
  -H "Authorization: Bearer $TOKEN" \
  -H "apikey: YOUR_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"action":"sign","file_name":"test.png","content_type":"image/png","folder":"topups"}'
```

The response contains `upload_url`, `public_url` and `key`.

---

## 8. Folder permissions built into the function

| Caller | Allowed folders |
| --- | --- |
| Customer (no `staff` row) | `topups`, `support` |
| Staff (`admin`, `ops`, `support`) | `topups`, `support`, `banners`, `site`, `qr`, `content`, `staff` |

A customer cannot upload into `banners` or `qr`. A blocked customer is not special-cased in `media` (the function only checks the Auth token), but they cannot create a top-up because the `topup` function rejects blocked accounts. If you want to block uploads for blocked profiles too, add a profile status check in `media/index.ts`.

Accepted types: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/heic`, `image/heif`. Maximum 6 MB is enforced in the app; the bucket itself accepts larger files, so keep the client check or add a signed `Content-Length` condition.

---

## 9. Rotating keys and deleting images

**Rotate the token:** Cloudflare → R2 → Manage R2 API Tokens → delete `rechargepay-supabase`, create a new one, update `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` in Supabase secrets. Old images keep working because public URLs do not contain credentials.

**Delete an image:** delete the object in the R2 dashboard. The Postgres row keeps a URL that now 404s; set `screenshot_url` to `null` if needed. Do not delete payment proofs while a top-up is under review.

**Lifecycle:** consider an R2 lifecycle rule to delete `support/` objects after 90 days. Do **not** auto-delete `topups/` while disputes are possible; financial proof should be kept for at least a year.

**Cost control:** R2 charges storage only (no egress). Screenshots are usually 100–500 KB. 10 GB holds tens of thousands of proofs.

---

## 10. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `MEDIA_NOT_CONFIGURED` (503) | one of the five secrets is missing | `supabase secrets list`, then set the missing one |
| `UNAUTHENTICATED` (401) | no `Authorization: Bearer` header | Sign in again; the app sends the Supabase access token |
| `SESSION_EXPIRED` (401) | token expired | The app refreshes on launch; sign in again |
| `FOLDER_NOT_ALLOWED` (403) | customer tried a staff folder | Use `topups` or `support` for customer uploads |
| `UNSUPPORTED_IMAGE` (415) | HEIC from an unusual camera or a PDF | Convert to JPG/PNG/WEBP |
| CORS error in the browser console | missing `PUT` or `Content-Type` in the R2 CORS policy | Paste the policy from section 5 |
| `SignatureDoesNotMatch` (403) | wrong keys, wrong bucket, or an extra Authorization header on the PUT | Recheck secrets and remove extra headers |
| Upload succeeds but the public URL 404s | bucket is private or `R2_PUBLIC_BASE_URL` is wrong | Enable Custom Domain / r2.dev, match the base URL exactly (no trailing slash needed) |
| Images load slowly | r2.dev rate limiting | Use a custom domain on Cloudflare |
| Admin QR upload says “Cloudflare R2 rejected (HTTP 403)” | token is read-only or scoped to another bucket | Recreate the token with Object Read & Write on this bucket |
| Admin says it cannot find the media function | `VITE_FUNCTIONS_URL` points somewhere else | Set it to `https://YOUR-PROJECT.supabase.co/functions/v1` and restart Vite |

**Verify a presigned URL by hand:** copy `upload_url` from the function response and run

```bash
curl -i -X PUT "$UPLOAD_URL" -H "Content-Type: image/png" --data-binary @test.png
```

A `200` means R2 accepts the signature. A `403` with `SignatureDoesNotMatch` means the credentials or bucket are wrong. A `403` with a CORS message only happens in a browser, not with curl.
