import { AwsClient } from "npm:aws4fetch@1.0.20";
import { ApiError, json, preflight, readJson, requiredString } from "../_shared/http.ts";
import { admin } from "../_shared/db.ts";
import { errorResponse } from "../_shared/auth.ts";

/**
 * Images live in Cloudflare R2. The app asks this function for a short-lived
 * presigned PUT URL, uploads the file straight to R2, and stores the public
 * URL in Postgres (top-up screenshot, banner, UPI QR, legal page image).
 *
 * Required secrets:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET,
 *   R2_PUBLIC_BASE_URL (e.g. https://cdn.rechargepay.in)
 * Optional:
 *   R2_ENDPOINT (defaults to https://<account>.r2.cloudflarestorage.com)
 */

type Body = {
  action?: "sign";
  file_name?: string;
  content_type?: string;
  folder?: string;
};

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

const CUSTOMER_FOLDERS = new Set(["topups", "support"]);
const STAFF_FOLDERS = new Set(["topups", "support", "banners", "site", "qr", "content", "staff"]);

async function requireUser(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new ApiError("Sign in to upload files.", 401, "UNAUTHENTICATED");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) {
    throw new ApiError("Your session has expired. Sign in again.", 401, "SESSION_EXPIRED");
  }
  const { data: staff } = await admin
    .from("staff")
    .select("role,is_active")
    .eq("user_id", data.user.id)
    .maybeSingle();
  return {
    id: data.user.id,
    role: staff?.is_active ? (staff.role as "admin" | "ops" | "support") : null,
  };
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  try {
    const user = await requireUser(req);
    const body = await readJson<Body>(req);

    if (body.action && body.action !== "sign") {
      throw new ApiError("Unknown action.", 400, "UNKNOWN_ACTION");
    }

    const contentType = requiredString(body.content_type, "content_type", 5, 60).toLowerCase();
    const extension = ALLOWED_TYPES[contentType];
    if (!extension) {
      throw new ApiError("Upload a JPG, PNG, WEBP or HEIC image.", 415, "UNSUPPORTED_IMAGE");
    }

    const folder = (body.folder ?? "topups").trim().toLowerCase();
    const allowed = user.role ? STAFF_FOLDERS : CUSTOMER_FOLDERS;
    if (!allowed.has(folder)) {
      throw new ApiError("You cannot upload to that folder.", 403, "FOLDER_NOT_ALLOWED");
    }

    const accountId = Deno.env.get("R2_ACCOUNT_ID");
    const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
    const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
    const bucket = Deno.env.get("R2_BUCKET");
    const publicBase = (Deno.env.get("R2_PUBLIC_BASE_URL") ?? "").replace(/\/+$/, "");

    if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicBase) {
      throw new ApiError(
        "Image storage is not configured. Ask the administrator to set the R2 secrets.",
        503,
        "MEDIA_NOT_CONFIGURED",
      );
    }

    const endpoint = (Deno.env.get("R2_ENDPOINT") ??
      `https://${accountId}.r2.cloudflarestorage.com`).replace(/\/+$/, "");

    const original = (body.file_name ?? "image").replace(/[^a-zA-Z0-9._-]/g, "").slice(-40);
    const base = original.replace(/\.[a-zA-Z0-9]+$/, "").slice(0, 24) || "image";
    const random = crypto.randomUUID().slice(0, 8);
    const key = `${folder}/${user.id}/${Date.now()}-${random}-${base}.${extension}`;

    const client = new AwsClient({
      accessKeyId,
      secretAccessKey,
      service: "s3",
      region: "auto",
    });

    const target = new URL(`${endpoint}/${bucket}/${key}`);
    target.searchParams.set("X-Amz-Expires", "900");
    const signed = await client.sign(target.toString(), {
      method: "PUT",
      headers: { "Content-Type": contentType },
      aws: { signQuery: true },
    });

    return json({
      ok: true,
      upload_url: signed.url,
      public_url: `${publicBase}/${key}`,
      key,
      method: "PUT",
      headers: { "Content-Type": contentType },
      expires_in: 900,
    });
  } catch (err) {
    return errorResponse(err);
  }
});
