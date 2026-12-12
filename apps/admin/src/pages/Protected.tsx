import { Loader2 } from "lucide-react";
import { useAuth } from "../lib/auth";
import { isConfigured, supabase } from "../lib/supabase";

export function Protected({ children }: { children: React.ReactNode }) {
  const { session, staff, loading, error } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F8] text-sm text-slate-500">
        <Loader2 size={18} className="mr-2 animate-spin" /> Loading the console…
      </div>
    );
  }

  if (!session) {
    window.location.replace("/login");
    return null;
  }

  if (!staff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F8] px-5">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-extrabold text-slate-900">Staff access required</h1>
          <p className="mt-2 text-sm text-slate-500">
            {error ?? "This account does not have an active staff role."}
          </p>
          <button
            onClick={async () => {
              await supabase.auth.signOut();
              window.location.href = "/login";
            }}
            className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function SetupNotice() {
  if (isConfigured) return null;
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#0B1F33] px-5">
      <div className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-2xl">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Almost there</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">Connect Supabase</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          Create <code className="rounded bg-slate-100 px-1">apps/admin/.env.local</code> with:
        </p>
        <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-900 p-4 text-[11px] leading-relaxed text-emerald-300">
{`VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY`}
        </pre>
        <p className="mt-4 text-xs text-slate-500">
          Then restart <code>pnpm dev</code>. The anon key is public; never put the service-role key in this app.
        </p>
      </div>
    </div>
  );
}
