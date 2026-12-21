import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Zap } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Button, Input } from "../components/ui";

export function LoginPage() {
  const { session, staff, signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session && staff) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-login">
      <div className="admin-login-aside relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
        <div className="login-orb pointer-events-none absolute -right-24 top-10 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="login-orb pointer-events-none absolute -bottom-24 left-0 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10">
            <svg viewBox="0 0 64 64" className="h-7 w-7">
              <g fill="#F5F4F0">
                <rect x="16" y="37" width="8" height="15" rx="3.5" />
                <rect x="28" y="29" width="8" height="23" rx="3.5" />
                <rect x="40" y="21" width="8" height="31" rx="3.5" />
                <circle cx="46" cy="16" r="3.6" />
              </g>
            </svg>
          </span>
          <div>
            <p className="text-lg font-extrabold tracking-tight">Pay2Smart</p>
            <p className="text-[11px] font-medium text-slate-300">Operations console</p>
          </div>
        </div>

        <div className="relative mt-auto max-w-lg">
          <h1 className="admin-login-headline mt-3 text-4xl font-extrabold leading-tight tracking-tight">
            Recharges, bills and wallets — under control.
          </h1>
          <p className="admin-login-copy mt-4 text-sm leading-relaxed text-slate-300">
            Approve UTR top-ups, watch settlement in real time, manage every biller, and answer customers
            without leaving one screen.
          </p>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              { icon: Zap, title: "Instant", text: "Wallet & UPI" },
              { icon: ShieldCheck, title: "Controlled", text: "Roles & audit" },
              { icon: LockKeyhole, title: "Private", text: "RLS by default" },
            ].map((f) => (
              <div key={f.title} className="admin-login-feature rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <f.icon size={18} className="text-emerald-400" />
                <p className="mt-3 text-sm font-semibold">{f.title}</p>
                <p className="text-[11px] text-slate-400">{f.text}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="admin-login-footnote relative mt-auto pt-12 text-[11px] text-slate-500">
          India-first recharge & bill payments · Built on Supabase
        </p>
      </div>

      <div className="admin-login-main flex items-center justify-center px-5 py-10">
        <div className="admin-login-card w-full max-w-[390px]">
          <div className="admin-login-mobile-brand mb-8 flex items-center gap-2 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B1F33]">
              <svg viewBox="0 0 64 64" className="h-5 w-5">
                <g fill="#F5F4F0">
                <rect x="16" y="37" width="8" height="15" rx="3.5" />
                <rect x="28" y="29" width="8" height="23" rx="3.5" />
                <rect x="40" y="21" width="8" height="31" rx="3.5" />
                <circle cx="46" cy="16" r="3.6" />
              </g>
              </svg>
            </span>
            <span className="text-sm font-extrabold">Pay2Smart Admin</span>
          </div>

          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">Welcome back</h2>
          <p className="mt-1 text-sm text-slate-500">Use the staff account created for you in Supabase Auth.</p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Email</span>
              <div className="relative">
                <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="pl-9"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Password</span>
              <div className="relative">
                <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  type={show ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="px-9"
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            {error ? (
              <div className="admin-login-error rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-relaxed text-rose-700">
                {error}
              </div>
            ) : null}

            <Button type="submit" loading={loading} className="w-full" icon={<ArrowRight size={16} />}>
              Sign in
            </Button>
          </form>

          <div className="admin-login-note mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4 text-[11px] leading-relaxed text-slate-500">
            <p className="font-semibold text-slate-700">First time here?</p>
            <p className="mt-1">
              Create the first staff user in Supabase Auth, then insert their <code>user_id</code> into{" "}
              <code>public.staff</code> with role <code>admin</code>. The setup guide has the exact SQL.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
