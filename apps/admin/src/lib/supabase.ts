import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && key && !url.includes("YOUR-PROJECT"));

export const supabase = createClient(
  isConfigured ? (url as string) : "http://127.0.0.1:54321",
  isConfigured ? (key as string) : "missing-key",
  { auth: { persistSession: true, autoRefreshToken: true } },
);
