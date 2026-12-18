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

const PROFILE_FIELDS = "id,email,phone,full_name,status,tpin_hash,referral_code,created_at";

function bearer(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new ApiError("Sign in to continue.", 401, "UNAUTHENTICATED");
  return token;
}

/**
 * Creates the profile + wallet for an Auth user that predates the signup
 * trigger. Safe to call repeatedly: a concurrent insert simply loses the race
 * and the caller re-reads the row.
 */
async function bootstrapProfile(user: {
  id: string;
  email?: string | null;
  phone?: string | null;
  user_metadata?: Record<string, unknown> | null;
}): Promise<Customer | null> {
  const meta = user.user_metadata ?? {};
  const name = String(meta.full_name ?? meta.name ?? "").trim() || "Pay2Smart user";
  const phone = String(user.phone ?? meta.phone ?? "").trim() || null;
  const email = user.email?.trim() || `${user.id}@phone.pay2smart.in`;
  const referral = user.id.replace(/-/g, "").slice(0, 8).toUpperCase();

  const { data, error } = await admin
    .from("profiles")
    .insert({
      id: user.id,
      email,
      phone,
      full_name: name.slice(0, 60),
      referral_code: referral,
    })
    .select(PROFILE_FIELDS)
    .maybeSingle();

  if (error) {
    // 23505 = another request created it between our read and insert.
    if ((error as { code?: string }).code !== "23505") {
      console.error("profile bootstrap failed", error.code, error.message);
      return null;
    }
  }

  await admin.from("wallets").upsert({ user_id: user.id }, { onConflict: "user_id" });

  const { data: profile, error: readError } = await admin
    .from("profiles")
    .select(PROFILE_FIELDS)
    .eq("id", user.id)
    .maybeSingle();
  if (readError) {
    console.error("profile re-read failed", readError.code, readError.message);
    return null;
  }
  return (data ?? profile) as Customer | null;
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

  const { data: found, error: profileError } = await admin
    .from("profiles")
    .select(PROFILE_FIELDS)
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    // A query/permission failure is a server problem, not a missing account.
    // Do not tell the customer to sign in again: that loops them forever.
    console.error("profile lookup failed", profileError.code, profileError.message);
    throw new ApiError("Could not load your account. Please try again.", 500, "ACCOUNT_LOAD_FAILED");
  }

  let profile = found as Customer | null;
  if (!profile) {
    profile = await bootstrapProfile(user);
  }
  if (!profile) {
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

  return profile;
}

export type StaffActor = {
  user_id: string;
  email: string;
  full_name: string;
  role: "admin" | "ops" | "support";
};

/** Verifies a staff member's Supabase session for staff-only edge functions. */
export async function requireStaff(
  req: Request,
  roles: Array<StaffActor["role"]> = ["admin", "ops"],
): Promise<StaffActor> {
  const token = bearer(req);
  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;
  if (error || !user) {
    throw new ApiError("Your session has expired. Sign in again.", 401, "SESSION_EXPIRED");
  }
  const { data: staffRow, error: staffError } = await admin
    .from("staff")
    .select("user_id,email,full_name,role,is_active")
    .eq("user_id", user.id)
    .maybeSingle();
  if (staffError) {
    console.error("staff lookup failed", staffError.code, staffError.message);
    throw new ApiError("Could not verify your staff access.", 500, "STAFF_LOAD_FAILED");
  }
  if (!staffRow || !staffRow.is_active) {
    throw new ApiError("Staff access is required.", 403, "NOT_STAFF");
  }
  if (!roles.includes(staffRow.role as StaffActor["role"])) {
    throw new ApiError("Your role cannot perform this action.", 403, "NOT_ALLOWED");
  }
  return {
    user_id: String(staffRow.user_id),
    email: String(staffRow.email ?? ""),
    full_name: String(staffRow.full_name ?? ""),
    role: staffRow.role as StaffActor["role"],
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) return fail(err.message, err.status, err.code);
  const message = err instanceof Error ? err.message : "Something went wrong.";
  console.error("unhandled", err);
  return fail(message, 500, "INTERNAL");
}
