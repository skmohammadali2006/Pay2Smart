import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!url || !serviceKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set for edge functions.");
}

// Bypasses RLS. Never send this client's results straight to the app without
// shaping them: it can read every customer's wallet and profile.
export const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export type AppSettings = {
  id: number;
  app_name: string;
  app_tagline: string;
  support_whatsapp: string;
  support_phone: string;
  support_email: string;
  upi_vpa: string;
  upi_name: string;
  upi_qr_url: string;
  upi_instructions: string;
  signup_enabled: boolean;
  provider_mode: "demo" | "live";
  provider_name: string;
  min_topup_paise: number;
  max_topup_paise: number;
  min_recharge_paise: number;
  max_recharge_paise: number;
  cashback_percent_bps: number;
  referral_bonus_paise: number;
  maintenance_mode: boolean;
  maintenance_message: string;
  announcement: string;
};

export async function getSettings(): Promise<AppSettings> {
  const { data, error } = await admin.from("app_settings").select("*").eq("id", 1).single();
  if (error || !data) throw new Error("App settings are missing. Run the seed migration.");
  return data as AppSettings;
}

export async function audit(entry: {
  actor_id?: string | null;
  actor_email?: string | null;
  action: string;
  entity?: string;
  entity_id?: string;
  details?: Record<string, unknown>;
}) {
  await admin.from("audit_log").insert({
    actor_id: entry.actor_id ?? null,
    actor_email: entry.actor_email ?? null,
    action: entry.action,
    entity: entry.entity ?? "",
    entity_id: entry.entity_id ?? "",
    details: entry.details ?? {},
  });
}
