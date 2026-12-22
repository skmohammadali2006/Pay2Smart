import { supabase } from "./supabase";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "") ?? "";
const ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "";
const FUNCTIONS_URL = (
  (import.meta.env.VITE_FUNCTIONS_URL as string | undefined)?.replace(/\/+$/, "") ||
  (SUPABASE_URL ? `${SUPABASE_URL}/functions/v1` : "")
);

export type RobotikBalance = {
  lapu_id?: number | string;
  lapu_no?: string;
  status?: string;
  balance?: number;
  currency?: string;
  error?: string;
};

export type BalanceResponse = {
  ok?: boolean;
  provider?: string;
  result?: {
    status: string;
    operator_id?: number | string;
    operator?: string;
    lapu_count?: number;
    balances?: RobotikBalance[];
    wallet_balance?: number;
    message?: string;
  };
};

export type RequeryResponse = {
  ok?: boolean;
  checked?: boolean;
  throttled?: boolean;
  already_final?: boolean;
  retry_after_seconds?: number;
  order?: Record<string, unknown>;
};

/** Calls a staff-only edge function with the current admin session token. */
export async function callStaffFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!FUNCTIONS_URL) {
    throw new Error("Set VITE_SUPABASE_URL (or VITE_FUNCTIONS_URL) in apps/admin/.env.local first.");
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your admin session expired. Sign in again.");

  const response = await fetch(`${FUNCTIONS_URL}/${name}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown> & {
    ok?: boolean;
    error?: string;
  };
  if (!response.ok || payload.error) {
    throw new Error(payload.error ?? `Request failed (HTTP ${response.status}).`);
  }
  return payload as T;
}
