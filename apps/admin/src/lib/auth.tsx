import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { Staff } from "./types";

type AuthContextValue = {
  session: Session | null;
  staff: Staff | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshStaff: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<Staff | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStaff = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setStaff(null);
      return;
    }
    const { data, error: staffError } = await supabase
      .from("staff")
      .select("*")
      .eq("user_id", activeSession.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (staffError) {
      setError(staffError.message);
      setStaff(null);
      return;
    }
    if (!data) {
      setError("This account is not a RechargePay staff member. Ask an admin to add you.");
      setStaff(null);
      return;
    }
    setError(null);
    setStaff(data as Staff);
  }, []);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      await loadStaff(data.session);
      if (!cancelled) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, next) => {
      setSession(next);
      await loadStaff(next);
      setLoading(false);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [loadStaff]);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) throw new Error(signInError.message);

    const { data: staffRow, error: staffError } = await supabase
      .from("staff")
      .select("*")
      .eq("user_id", data.user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (staffError) throw new Error(staffError.message);
    if (!staffRow) {
      await supabase.auth.signOut();
      throw new Error("This account is not an active staff member.");
    }
    setStaff(staffRow as Staff);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setStaff(null);
  }, []);

  const refreshStaff = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await loadStaff(data.session);
  }, [loadStaff]);

  const value = useMemo(
    () => ({ session, staff, loading, error, signIn, signOut, refreshStaff }),
    [session, staff, loading, error, signIn, signOut, refreshStaff],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function canManage(role: string | undefined, area: "catalog" | "money" | "settings" | "staff" | "support") {
  if (!role) return false;
  if (role === "admin") return true;
  if (role === "ops") return area !== "staff" && area !== "settings";
  if (role === "support") return area === "support";
  return false;
}
