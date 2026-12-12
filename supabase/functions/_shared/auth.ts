import { ApiError, fail } from "./http.ts";
import { admin } from "./db.ts";

export type Customer = {
  id: string;
  email: string;
  phone: string | null;
  full_name: string;
  status: "active" | "blocked" | "closed";
  tpin_hash: string | null;
  referral_code: string;
  created_at: string;
};

function bearer(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new ApiError("Sign in to continue.", 401, "UNAUTHENTICATED");
  return token;
}

/**
 * Verifies a Supabase Auth access token with GoTrue (works for both legacy
 * HS256 projects and projects using the new asymmetric JWT signing keys), then
 * loads the customer profile.
 */
export async function requireCustomer(req: Request): Promise<Customer> {
  const token = bearer(req);

  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;
  if (error || !user) {
    throw new ApiError("Your session has expired. Sign in again.", 401, "SESSION_EXPIRED");
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id,email,phone,full_name,status,tpin_hash,referral_code,created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    throw new ApiError("Account not found. Please sign in again.", 401, "ACCOUNT_NOT_FOUND");
  }
  if (profile.status === "blocked") {
    throw new ApiError("This account is blocked. Contact support for help.", 403, "ACCOUNT_BLOCKED");
  }
  if (profile.status === "closed") {
    throw new ApiError("This account is closed.", 403, "ACCOUNT_CLOSED");
  }

  // Keep the mirrored email in sync with the Auth identity.
  if (user.email && user.email !== profile.email) {
    await admin.from("profiles").update({ email: user.email }).eq("id", user.id);
    profile.email = user.email;
  }

  return profile as Customer;
}

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) return fail(err.message, err.status, err.code);
  const message = err instanceof Error ? err.message : "Something went wrong.";
  console.error("unhandled", err);
  return fail(message, 500, "INTERNAL");
}
