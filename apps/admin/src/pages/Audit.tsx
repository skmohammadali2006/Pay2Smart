import { useCallback, useEffect, useState } from "react";
import { ClipboardList, RefreshCw, Search } from "lucide-react";
import { supabase } from "../lib/supabase";
import { dateTime } from "../lib/format";
import type { AuditEntry } from "../lib/types";
import { Button, Card, EmptyState, Input, PageHeader, Select, Spinner, TableWrap } from "../components/ui";

const PAGE_SIZE = 40;

export function AuditPage() {
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [entity, setEntity] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    let query = supabase.from("audit_log").select("*", { count: "exact" });
    if (entity) query = query.eq("entity", entity);
    const term = q.trim().replaceAll(/[,()]/g, " ").trim();
    if (term) query = query.or(`action.ilike.%${term}%,actor_email.ilike.%${term}%,entity_id.ilike.%${term}%`);
    query
      .order("created_at", { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
      .then(({ data, count, error: err }) => {
        if (cancelled) return;
        setLoading(false);
        if (err) setError(err.message);
        else {
          setError(null);
          setRows((data ?? []) as AuditEntry[]);
          setTotal(count ?? 0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [q, entity, page, refreshKey]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(search);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Accountability"
        title="Audit log"
        subtitle="Every wallet adjustment, refund, status change and settings update, with the staff member who made it."
        action={
          <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} onClick={load}>
            Refresh
          </Button>
        }
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search action, staff email or entity id…" className="pl-9" />
          </div>
          <Select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(0); }} className="w-auto min-w-[160px]">
            <option value="">All entities</option>
            {["order", "user", "wallet", "topup", "settings", "coupon", "staff", "catalogue"].map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </Select>
          <span className="ml-auto text-xs text-slate-500">{total.toLocaleString("en-IN")} entries</span>
        </div>
      </Card>

      {error ? <Card className="mb-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</Card> : null}

      <Card>
        {loading ? (
          <Spinner label="Loading audit trail…" />
        ) : rows.length === 0 ? (
          <EmptyState icon={<ClipboardList size={20} />} title="No audit entries" description="Actions performed in the console will be recorded here." />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[880px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">When</th>
                  <th className="px-3 py-3 font-semibold">Staff</th>
                  <th className="px-3 py-3 font-semibold">Action</th>
                  <th className="px-3 py-3 font-semibold">Entity</th>
                  <th className="px-5 py-3 text-right font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className="border-b border-slate-50 last:border-0">
                    <td className="whitespace-nowrap px-5 py-3 text-[11px] text-slate-500">{dateTime(a.created_at)}</td>
                    <td className="px-3 py-3">
                      <p className="text-xs font-medium text-slate-700">{a.actor_email || "system"}</p>
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">{a.action}</span>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-slate-600">
                      {a.entity || "—"}
                      {a.entity_id ? <span className="ml-1 font-mono text-slate-400">{a.entity_id.slice(0, 12)}…</span> : null}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {Object.keys(a.details ?? {}).length ? (
                        <button
                          onClick={() => setExpanded(expanded === a.id ? null : a.id)}
                          className="text-[11px] font-semibold text-emerald-700 hover:underline"
                        >
                          {expanded === a.id ? "Hide" : "View"}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                      {expanded === a.id ? (
                        <pre className="mt-2 max-w-[320px] overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-left text-[10px] leading-relaxed text-emerald-300">
                          {JSON.stringify(a.details, null, 2)}
                        </pre>
                      ) : null}
                    </td>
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
              <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
