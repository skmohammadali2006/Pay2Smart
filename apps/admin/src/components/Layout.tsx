import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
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
import { Avatar, cn } from "./ui";

const NAV = [
  {
    section: "Workspace",
    items: [
      { to: "/", label: "Overview", icon: LayoutDashboard, roles: ["admin", "ops", "support"] },
      { to: "/orders", label: "Orders", icon: ReceiptText, roles: ["admin", "ops", "support"] },
      { to: "/users", label: "Customers", icon: Users, roles: ["admin", "ops", "support"] },
    ],
  },
  {
    section: "Money movement",
    items: [
      { to: "/topups", label: "Top-ups & UTR", icon: Wallet, roles: ["admin", "ops", "support"] },
      { to: "/coupons", label: "Coupons", icon: Ticket, roles: ["admin", "ops"] },
    ],
  },
  {
    section: "Product setup",
    items: [
      { to: "/catalog", label: "Services & plans", icon: BookOpen, roles: ["admin", "ops"] },
      { to: "/content", label: "Banners & offers", icon: Star, roles: ["admin", "ops"] },
    ],
  },
  {
    section: "Customer experience",
    items: [
      { to: "/support", label: "Support inbox", icon: Headphones, roles: ["admin", "ops", "support"] },
      { to: "/notifications", label: "Notifications", icon: Bell, roles: ["admin", "ops", "support"] },
    ],
  },
  {
    section: "Administration",
    items: [
      { to: "/settings", label: "Settings", icon: Settings, roles: ["admin"] },
      { to: "/audit", label: "Audit log", icon: ClipboardList, roles: ["admin", "ops"] },
      { to: "/staff", label: "Staff & roles", icon: ShieldCheck, roles: ["admin"] },
    ],
  },
];

const PAGE_INFO: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Overview", subtitle: "A clear view of activity across Pay2Smart." },
  "/orders": { title: "Orders", subtitle: "Track recharge requests, outcomes and customer receipts." },
  "/users": { title: "Customers", subtitle: "Customer accounts, wallet status and activity." },
  "/topups": { title: "Top-ups & UTR", subtitle: "Review payment proofs and manage wallet credits." },
  "/coupons": { title: "Coupons", subtitle: "Manage discounts, limits and campaign availability." },
  "/catalog": { title: "Services & plans", subtitle: "Control the services and plans available in the app." },
  "/content": { title: "Banners & offers", subtitle: "Publish app banners, offers and customer-facing pages." },
  "/support": { title: "Support inbox", subtitle: "Resolve customer questions and support conversations." },
  "/notifications": { title: "Notifications", subtitle: "Send updates to customers and manage announcements." },
  "/settings": { title: "Settings", subtitle: "Configure payment, provider and app-wide behaviour." },
  "/audit": { title: "Audit log", subtitle: "Review staff actions and operational events." },
  "/staff": { title: "Staff & roles", subtitle: "Manage console access and staff permissions." },
};

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  ops: "Operations",
  support: "Support",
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
    let active = true;
    supabase
      .from("app_settings")
      .select("provider_mode,maintenance_mode")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        setMode((data?.provider_mode as "demo" | "live") ?? null);
        setMaintenance(Boolean(data?.maintenance_mode));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  const role = staff?.role ?? "";
  const routeKey = location.pathname.startsWith("/users/") ? "/users" : location.pathname;
  const page = PAGE_INFO[routeKey] ?? { title: "Pay2Smart", subtitle: "Operations workspace." };
  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date());

  return (
    <div className="admin-shell">
      <button
        type="button"
        aria-label="Close navigation"
        className={cn("admin-sidebar-backdrop", open && "is-visible")}
        onClick={() => setOpen(false)}
      />

      <aside className={cn("admin-sidebar", open && "is-open")} aria-label="Main navigation">
        <div className="admin-brand">
          <div className="admin-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 64 64">
              <g fill="currentColor">
                <rect x="12" y="37" width="8" height="15" rx="3.5" />
                <rect x="25" y="28" width="8" height="24" rx="3.5" />
                <rect x="38" y="19" width="8" height="33" rx="3.5" />
                <circle cx="46" cy="14" r="4" />
              </g>
            </svg>
          </div>
          <div className="admin-brand-copy">
            <span className="admin-brand-name">Pay2Smart</span>
            <span className="admin-brand-caption">Control centre</span>
          </div>
          <button
            type="button"
            className="admin-icon-button admin-sidebar-close"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="admin-workspace-chip">
          <span className="admin-workspace-avatar"><Activity size={15} /></span>
          <span>
            <strong>Operations</strong>
            <small>Management workspace</small>
          </span>
          <span className="admin-workspace-dot" />
        </div>

        <nav className="admin-nav">
          {NAV.map((group) => {
            const items = group.items.filter((item) => item.roles.includes(role));
            if (!items.length) return null;
            return (
              <section className="admin-nav-group" key={group.section}>
                <p className="admin-nav-heading">{group.section}</p>
                <div className="admin-nav-items">
                  {items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === "/"}
                      className={({ isActive }) => cn("admin-nav-link", isActive && "is-active")}
                    >
                      {({ isActive }) => (
                        <>
                          <span className="admin-nav-icon"><item.icon size={18} strokeWidth={1.9} /></span>
                          <span className="admin-nav-label">{item.label}</span>
                          {isActive ? <span className="admin-nav-current" /> : null}
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              </section>
            );
          })}
        </nav>

        <div className="admin-sidebar-bottom">
          <div className="admin-sidebar-status">
            <span className={cn("admin-status-indicator", maintenance ? "is-warning" : "is-ready")} />
            <div>
              <strong>{maintenance ? "Maintenance enabled" : "Workspace ready"}</strong>
              <small>{mode === "live" ? "Live provider mode" : mode === "demo" ? "Demo provider mode" : "Pay2Smart admin"}</small>
            </div>
          </div>

          <div className="admin-account-wrap">
            <button
              type="button"
              className="admin-account-button"
              onClick={() => setMenuOpen((value) => !value)}
              aria-expanded={menuOpen}
            >
              <Avatar name={staff?.full_name || staff?.email || "Staff"} className="admin-account-avatar" />
              <span className="admin-account-copy">
                <strong>{staff?.full_name || "Staff account"}</strong>
                <small>{ROLE_LABELS[role] ?? role}</small>
              </span>
              <ChevronDown size={16} className={cn("admin-account-chevron", menuOpen && "is-open")} />
            </button>
            {menuOpen ? (
              <div className="admin-account-menu">
                <p className="admin-account-email">{staff?.email}</p>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    navigate("/login");
                  }}
                >
                  <LogOut size={15} /> Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </aside>

      <div className="admin-main-column">
        <header className="admin-topbar">
          <div className="admin-topbar-leading">
            <button
              type="button"
              className="admin-icon-button admin-mobile-menu"
              onClick={() => setOpen(true)}
              aria-label="Open navigation"
              aria-expanded={open}
            >
              <Menu size={20} />
            </button>
            <div className="admin-heading-copy">
              <div className="admin-breadcrumb">
                <span>Pay2Smart</span>
                <ChevronRight size={13} />
                <strong>{page.title}</strong>
              </div>
              <h1>{page.title}</h1>
              <p>{page.subtitle}</p>
            </div>
          </div>

          <div className="admin-topbar-actions">
            <div className="admin-date-chip">
              <CalendarDays size={15} />
              <span>{dateLabel}</span>
            </div>
            {maintenance ? (
              <span className="admin-mode-pill is-warning">
                <span className="admin-mode-dot" /> Maintenance
              </span>
            ) : null}
            {mode ? (
              <span className={cn("admin-mode-pill", mode === "live" ? "is-live" : "is-demo")}>
                <span className="admin-mode-dot" />
                {mode === "demo" ? "Demo mode" : "Live mode"}
              </span>
            ) : null}
            <span className="admin-topbar-divider" />
            <span className="admin-protected-chip" title="Staff-only workspace">
              <ShieldCheck size={16} />
              <span>Staff console</span>
            </span>
          </div>
        </header>

        <main className="admin-main-content">
          <div className="admin-content-inner">
            <Outlet />
          </div>
        </main>

        <footer className="admin-footer">
          <span>Pay2Smart Admin</span>
          <span className="admin-footer-separator">•</span>
          <span>Secure operations workspace</span>
          <span className="admin-footer-spacer" />
          <span><CircleDollarSign size={13} /> INR · Paise ledger</span>
        </footer>
      </div>
    </div>
  );
}
