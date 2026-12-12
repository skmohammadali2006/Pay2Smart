import { supabase } from "./supabase";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "") ?? "";
const ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "";
const FUNCTIONS_URL = (
  (import.meta.env.VITE_FUNCTIONS_URL as string | undefined)?.replace(/\/+$/, "") ||
  (SUPABASE_URL ? `${SUPABASE_URL}/functions/v1` : "")
);

export type MediaFolder = "banners" | "site" | "qr" | "content";

/**
 * Uploads an image to Cloudflare R2 through the `media` edge function.
 * The function returns a short-lived presigned PUT URL; the file goes straight
 * from the browser to R2, never through our own servers.
 */
export async function uploadImage(file: File, folder: MediaFolder): Promise<string> {
  if (!FUNCTIONS_URL) {
    throw new Error("Set VITE_SUPABASE_URL (or VITE_FUNCTIONS_URL) in apps/admin/.env.local first.");
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a JPG, PNG or WEBP image.");
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error("Choose an image smaller than 6 MB.");
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your admin session expired. Sign in again.");

  const signResponse = await fetch(`${FUNCTIONS_URL}/media`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "sign",
      file_name: file.name,
      content_type: file.type,
      folder,
    }),
  });

  const payload = (await signResponse.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    upload_url?: string;
    public_url?: string;
  };

  if (!signResponse.ok || !payload.upload_url || !payload.public_url) {
    throw new Error(payload.error ?? "Could not prepare the image upload.");
  }

  const put = await fetch(payload.upload_url, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });

  if (!put.ok) {
    throw new Error(`Cloudflare R2 rejected the upload (HTTP ${put.status}). Check the bucket CORS rules.`);
  }

  return payload.public_url;
}
