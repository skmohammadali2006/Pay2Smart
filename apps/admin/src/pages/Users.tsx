import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Download, Search, UserRound, Users } from "lucide-react";
import { supabase } from "../lib/supabase";
import { dateOnly, inr } from "../lib/format";
import type { AdminUser } from "../lib/types";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, Spinner, TableWrap } from "../components/ui";

const PAGE_SIZE = 25;

export function UsersPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(search);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    let query = supabase.from("admin_users").select("*", { count: "exact" });
    if (status) query = query.eq("status", status);
    const term = q.trim().replaceAll(/[,()]/g, " ").trim();
    if (term) {
      query = query.or(`phone.ilike.%${term}%,email.ilike.%${term}%,full_name.ilike.%${term}%,referral_code.ilike.%${term}%`);
    }
    query
      .order("created_at", { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
      .then(({ data, count, error: err }) => {
        if (cancelled) return;
        setLoading(false);
        if (err) {
          setError(err.message);
          return;
        }
        setError(null);
        setRows((data ?? []) as AdminUser[]);
        setTotal(count ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, [q, status, page]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Customers"
        title="People using Pay2Smart"
        subtitle="Search by mobile number, email, name or referral code. Open a profile to adjust the wallet."
        action={
          <Button
            variant="outline"
            size="sm"
            icon={<Download size={14} />}
            onClick={() => {
              const header = ["phone", "email", "name", "balance_inr", "orders", "lifetime_inr", "status", "joined"];
              const lines = rows.map((r) =>
                [r.phone, r.email, JSON.stringify(r.full_name), (r.balance_paise / 100).toFixed(2), r.orders_count, (r.lifetime_paise / 100).toFixed(2), r.status, r.created_at].join(","),
              );
              const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "pay2smart-customers.csv";
              a.click();
            }}
            disabled={!rows.length}
          >
            Export
          </Button>
        }
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search mobile, email, name or referral code…" className="pl-9" />
          </div>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className="w-auto min-w-[140px]">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
            <option value="closed">Closed</option>
          </Select>
          <span className="ml-auto text-xs text-slate-500">{total.toLocaleString("en-IN")} customers</span>
        </div>
      </Card>

      {error ? <Card className="mb-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</Card> : null}

      <Card>
        {loading ? (
          <Spinner label="Loading customers…" />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Users size={20} />} title="No customers found" description="Customers appear after they create an account in the app." />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[940px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-3 py-3 font-semibold">Phone</th>
                  <th className="px-3 py-3 font-semibold">Referral</th>
                  <th className="px-3 py-3 text-right font-semibold">Wallet</th>
                  <th className="px-3 py-3 text-right font-semibold">Orders</th>
                  <th className="px-3 py-3 text-right font-semibold">Lifetime</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr
                    key={u.id}
                    onClick={() => navigate(`/users/${u.id}`)}
                    className="cursor-pointer border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                          {(u.full_name || "?").slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-slate-800">{u.full_name || "Unnamed customer"}</p>
                          <p className="text-[11px] text-slate-500">{u.email || "No email"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-slate-600">{u.phone || "—"}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-500">{u.referral_code}</td>
                    <td className="px-3 py-3 text-right text-xs font-bold text-slate-900">{inr(u.balance_paise)}</td>
                    <td className="px-3 py-3 text-right text-xs text-slate-600">{u.orders_count}</td>
                    <td className="px-3 py-3 text-right text-xs text-slate-600">{inr(u.lifetime_paise)}</td>
                    <td className="px-3 py-3"><Badge status={u.status} /></td>
                    <td className="px-5 py-3 text-right text-[11px] text-slate-500">{dateOnly(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}

        {rows.length > 0 ? (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">Page {page + 1} of {pages}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Next <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-[11px] leading-relaxed text-slate-500">
        <UserRound size={15} className="mt-0.5 shrink-0 text-slate-400" />
        <p>
          Wallet adjustments are for refunds and corrections only. Each one requires a note and appears in the audit log.
          Customer TPINs are never visible to staff; resetting a TPIN lets the customer set a new one.
        </p>
      </div>
    </div>
  );
}
