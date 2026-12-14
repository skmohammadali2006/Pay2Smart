import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  BookOpen,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  Headphones,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  ShieldCheck,
  Star,
  Ticket,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { cn } from "./ui";
import { Avatar } from "./ui";

const NAV = [
  {
    section: "Workspace",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["admin", "ops", "support"] },
      { to: "/orders", label: "Orders", icon: ReceiptText, roles: ["admin", "ops", "support"] },
      { to: "/users", label: "Customers", icon: Users, roles: ["admin", "ops", "support"] },
    ],
  },
  {
    section: "Money",
    items: [
      { to: "/topups", label: "Top-ups & UTR", icon: Wallet, roles: ["admin", "ops", "support"] },
      { to: "/coupons", label: "Coupons", icon: Ticket, roles: ["admin", "ops"] },
    ],
  },
  {
    section: "Catalogue",
    items: [
      { to: "/catalog", label: "Services & plans", icon: BookOpen, roles: ["admin", "ops"] },
      { to: "/content", label: "Banners & offers", icon: Star, roles: ["admin", "ops"] },
    ],
  },
  {
    section: "Customer care",
    items: [
      { to: "/support", label: "Support inbox", icon: Headphones, roles: ["admin", "ops", "support"] },
      { to: "/notifications", label: "Notifications", icon: Bell, roles: ["admin", "ops", "support"] },
    ],
  },
  {
    section: "System",
    items: [
      { to: "/settings", label: "Settings", icon: Settings, roles: ["admin"] },
      { to: "/audit", label: "Audit log", icon: ClipboardList, roles: ["admin", "ops"] },
      { to: "/staff", label: "Staff & roles", icon: ShieldCheck, roles: ["admin"] },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/orders": "Orders",
  "/users": "Customers",
  "/topups": "Top-ups & UTR",
  "/coupons": "Coupons",
  "/catalog": "Services & plans",
  "/content": "Banners & offers",
  "/support": "Support inbox",
  "/notifications": "Notifications",
  "/settings": "Settings",
  "/audit": "Audit log",
  "/staff": "Staff & roles",
};

export function Layout() {
  const { staff, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mode, setMode] = useState<"demo" | "live" | null>(null);
  const [maintenance, setMaintenance] = useState(false);

  useEffect(() => {
    supabase
      .from("app_settings")
      .select("provider_mode,maintenance_mode")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        setMode((data?.provider_mode as "demo" | "live") ?? null);
        setMaintenance(Boolean(data?.maintenance_mode));
      });
  }, []);

  useEffect(() => {
    setOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  const role = staff?.role;
  const pageTitle = location.pathname.startsWith("/users/")
    ? "Customer profile"
    : TITLES[location.pathname] ?? "Pay2Smart";

  return (
    <div className="min-h-screen bg-[#F5F7F8] text-slate-900">
      {open ? (
        <div className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" onClick={() => setOpen(false)} />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col bg-[#0B1F33] text-slate-300 transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-[68px] items-center gap-3 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
            <svg viewBox="0 0 64 64" className="h-6 w-6" aria-hidden>
              <g fill="#F5F4F0">
                <rect x="16" y="37" width="8" height="15" rx="3.5" />
                <rect x="28" y="29" width="8" height="23" rx="3.5" />
                <rect x="40" y="21" width="8" height="31" rx="3.5" />
                <circle cx="46" cy="16" r="3.6" />
              </g>
            </svg>
          </div>
          <div className="leading-tight">
            <p className="text-sm font-extrabold tracking-tight text-white">Pay2Smart</p>
            <p className="text-[11px] font-medium text-slate-400">Admin console</p>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-white/5 lg:hidden"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {NAV.map((group) => {
            const items = group.items.filter((i) => role && i.roles.includes(role));
            if (!items.length) return null;
            return (
              <div key={group.section} className="mt-4 first:mt-2">
                <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                  {group.section}
                </p>
                <div className="space-y-0.5">
                  {items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === "/"}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                          isActive
                            ? "bg-white/[0.08] text-white shadow-inner"
                            : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100",
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <item.icon size={17} className={isActive ? "text-emerald-400" : ""} />
                          {item.label}
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/5"
          >
            <Avatar name={staff?.full_name || staff?.email || "S"} className="bg-emerald-600" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{staff?.full_name || "Staff"}</p>
              <p className="truncate text-[10px] uppercase tracking-wide text-emerald-400/80">{role}</p>
            </div>
            <ChevronDown size={14} className={cn("text-slate-500 transition-transform", menuOpen && "rotate-180")} />
          </button>
          {menuOpen ? (
            <div className="mt-1 overflow-hidden rounded-lg border border-white/10 bg-[#0F2A44]">
              <p className="truncate px-3 py-2 text-[11px] text-slate-400">{staff?.email}</p>
              <button
                onClick={async () => {
                  await signOut();
                  navigate("/login");
                }}
                className="flex w-full items-center gap-2 border-t border-white/10 px-3 py-2 text-xs text-rose-300 hover:bg-white/5"
              >
                <LogOut size={14} /> Sign out
              </button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 flex h-[68px] items-center gap-3 border-b border-slate-200/80 bg-[#F5F7F8]/85 px-4 backdrop-blur-md sm:px-6">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-white lg:hidden">
            <Menu size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-bold text-slate-900">{pageTitle}</h1>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {maintenance ? (
              <span className="hidden rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 sm:inline">
                Maintenance mode
              </span>
            ) : null}
            {mode ? (
              <span
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                  mode === "demo"
                    ? "border-sky-200 bg-sky-50 text-sky-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700",
                )}
              >
                {mode === "demo" ? "Demo provider" : "Live provider"}
              </span>
            ) : null}
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500">
              <CircleDollarSign size={17} />
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
