import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  FileSearch,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { callStaffFunction, type RequeryResponse } from "../lib/functions";
import { useAuth, canManage } from "../lib/auth";
import { useToast } from "../lib/toast";
import { inr, dateTime, timeAgo, titleCase } from "../lib/format";
import type { AdminOrder, Category } from "../lib/types";
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  TableWrap,
  Tabs,
  Textarea,
} from "../components/ui";

const PAGE_SIZE = 25;
const STATUS_TABS = ["all", "success", "processing", "refunded"] as const;

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const { staff } = useAuth();
  const { push } = useToast();
  const [status, setStatus] = useState<(typeof STATUS_TABS)[number]>("all");
  const [q, setQ] = useState(params.get("q") ?? "");
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [category, setCategory] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [rows, setRows] = useState<AdminOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminOrder | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundNote, setRefundNote] = useState("");
  const [refunding, setRefunding] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [requerying, setRequerying] = useState(false);

  useEffect(() => {
    supabase
      .from("categories")
      .select("id,name,is_active")
      .order("sort_order")
      .then(({ data }) => setCategories((data ?? []) as Category[]));
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(search);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setParams(q ? { q } : {}, { replace: true });
  }, [q, setParams]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    let query = supabase.from("admin_orders").select("*", { count: "exact" }).neq("status", "failed");
    if (status !== "all") query = query.eq("status", status);
    if (category) query = query.eq("category_id", category);
    const term = q.trim().replaceAll(/[,()]/g, " ").trim();
    if (term) {
      const parts = [
        `phone.ilike.%${term}%`,
        `full_name.ilike.%${term}%`,
        `account_ref.ilike.%${term}%`,
        `provider_ref.ilike.%${term}%`,
      ];
      if (/^\d+$/.test(term)) parts.push(`order_no.eq.${term}`);
      query = query.or(parts.join(","));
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
        setRows((data ?? []) as AdminOrder[]);
        setTotal(count ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, [status, category, q, page, reloadKey]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canRefund = canManage(staff?.role, "money");

  function exportCsv() {
    const header = ["order_no", "phone", "name", "service", "account", "amount_inr", "cashback_inr", "status", "created_at", "provider_ref"];
    const lines = rows.map((r) =>
      [
        r.order_no,
        r.phone,
        JSON.stringify(r.full_name ?? ""),
        JSON.stringify(r.category_name),
        JSON.stringify(r.account_ref),
        (r.amount_paise / 100).toFixed(2),
        (r.cashback_paise / 100).toFixed(2),
        r.status,
        r.created_at,
        r.provider_ref ?? "",
      ].join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `betapay-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function refund() {
    if (!selected) return;
    setRefunding(true);
    const { error: err } = await supabase.rpc("admin_refund_order", {
      p_order: selected.id,
      p_note: refundNote || "Refund issued from admin console",
    });
    setRefunding(false);
    if (err) {
      push({ title: "Refund failed", description: err.message, tone: "error" });
      return;
    }
    setRefundOpen(false);
    setRefundNote("");
    const refunded = selected.payable_paise ?? selected.amount_paise;
    setSelected(null);
    push({ title: "Order refunded", description: `${inr(refunded)} returned to the wallet.` });
    setReloadKey((k) => k + 1);
  }

  async function requery() {
    if (!selected || requerying) return;
    setRequerying(true);
    try {
      const response = await callStaffFunction<RequeryResponse>("provider", {
        action: "requery",
        order_id: selected.id,
      });
      const next = response.order as AdminOrder | undefined;
      if (next) {
        setSelected(next);
        setRows((list) => list.map((row) => (row.id === next.id ? next : row)));
      }
      const providerLabel = selected.provider === "zivpe" ? "ZivPe" : "Robotik";
      const windowSeconds = selected.provider === "zivpe" ? 30 : 90;
      if (response.checked) {
        const state = next?.status;
        push({
          title: state === "success" ? "Requery: payment successful" : state === "failed" ? "Requery: failed and refunded" : "Requery: still pending",
          description: next?.provider_message || `${providerLabel} status check recorded.`,
          tone: state === "failed" ? "error" : "success",
        });
      } else if (response.already_final) {
        push({ title: "Order is already settled", tone: "info" });
      } else {
        push({
          title: "Status check throttled",
          description: `${providerLabel} allows one status check every ${windowSeconds} seconds. Try again in ${response.retry_after_seconds ?? windowSeconds}s.`,
          tone: "info",
        });
      }
      setReloadKey((k) => k + 1);
    } catch (e) {
      push({
        title: "Requery failed",
        description: e instanceof Error ? e.message : "Try again.",
        tone: "error",
      });
    } finally {
      setRequerying(false);
    }
  }

  const copy = (value: string, what: string) => {
    navigator.clipboard?.writeText(value);
    push({ title: `${what} copied`, tone: "info" });
  };

  const statusCountHint = useMemo(
    () => (total ? `${total.toLocaleString("en-IN")} orders` : ""),
    [total],
  );

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Transactions"
        title="Orders"
        subtitle="Every recharge and bill payment, with provider references and refunds."
        action={
          <>
            <Button variant="outline" size="sm" icon={<Download size={14} />} onClick={exportCsv} disabled={!rows.length}>
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Refresh
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order no, phone, account, provider ref…"
              className="pl-9"
            />
          </div>
          <Select value={category} onChange={(e) => { setCategory(e.target.value); setPage(0); }} className="w-auto min-w-[180px]">
            <option value="">All services</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <div className="ml-auto text-xs text-slate-500">{statusCountHint}</div>
        </div>
        <div className="mt-3">
          <Tabs
            tabs={STATUS_TABS.map((s) => ({ id: s, label: s === "all" ? "All" : titleCase(s) }))}
            active={status}
            onChange={(s) => { setStatus(s); setPage(0); }}
          />
        </div>
      </Card>

      {error ? <Card className="mb-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</Card> : null}

      <Card>
        {loading ? (
          <Spinner label="Loading orders…" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<FileSearch size={20} />}
            title="No orders match"
            description="Try a different status, service or search term."
          />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[940px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Order</th>
                  <th className="px-3 py-3 font-semibold">Customer</th>
                  <th className="px-3 py-3 font-semibold">Service</th>
                  <th className="px-3 py-3 font-semibold">Account</th>
                  <th className="px-3 py-3 text-right font-semibold">Amount</th>
                  <th className="px-3 py-3 text-right font-semibold">Commission</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">When</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelected(o)}
                    className="cursor-pointer border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-800">#{o.order_no}</p>
                      <p className="text-[11px] capitalize text-slate-400">{o.category_icon}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="max-w-[150px] truncate text-xs font-medium text-slate-700">{o.full_name || "Customer"}</p>
                      <p className="text-[11px] text-slate-400">{o.phone}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-xs font-medium text-slate-700">{o.category_name}</p>
                      <p className="text-[11px] text-slate-400">{o.biller_name || o.operator_code || "—"}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-500">{o.account_ref}</td>
                    <td className="px-3 py-3 text-right">
                      <p className="text-xs font-bold text-slate-900">{inr(o.amount_paise)}</p>
                      {o.cashback_paise > 0 ? (
                        <p className="text-[10px] text-emerald-600">+{inr(o.cashback_paise)} cashback</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-right text-xs text-slate-600">{inr(o.commission_paise)}</td>
                    <td className="px-3 py-3"><Badge status={o.status} /></td>
                    <td className="px-5 py-3 text-right">
                      <p className="text-[11px] text-slate-500">{timeAgo(o.created_at)}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}

        {rows.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              Page {page + 1} of {pages} · {total.toLocaleString("en-IN")} orders
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" icon={<ArrowLeft size={14} />} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Next <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Order #${selected.order_no}` : ""}
        subtitle={selected ? `${selected.category_name} · ${dateTime(selected.created_at)}` : ""}
        footer={
          selected ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge status={selected.status} />
                <button
                  onClick={() => copy(selected.id, "Order ID")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                >
                  <Copy size={12} /> Copy ID
                </button>
              </div>
              <div className="flex items-center gap-2">
                {canRefund && selected.status === "processing" && (selected.provider === "robotik" || selected.provider === "zivpe") && selected.provider_submitted_at ? (
                  <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} loading={requerying} onClick={requery}>
                    Requery {selected.provider === "zivpe" ? "ZivPe" : "Robotik"}
                  </Button>
                ) : null}
                {canRefund && selected.status === "success" ? (
                  <Button variant="danger" size="sm" icon={<RotateCcw size={14} />} onClick={() => setRefundOpen(true)}>
                    Refund order
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Paid from wallet</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">{inr(selected.payable_paise ?? selected.amount_paise)}</p>
                  {(selected.coupon_discount_paise ?? 0) > 0 ? (
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Recharge {inr(selected.amount_paise)} · coupon −{inr(selected.coupon_discount_paise ?? 0)}
                    </p>
                  ) : null}
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">Cashback</p>
                  <p className="text-sm font-bold text-emerald-600">{inr(selected.cashback_paise)}</p>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["Customer", selected.full_name || "—"],
                ["Phone", selected.phone],
                ["Service", selected.category_name],
                ["Biller / operator", selected.biller_name || selected.operator_code || "—"],
                ["Account", selected.account_ref],
                ["Circle", selected.circle_code || "—"],
                ["Commission", inr(selected.commission_paise)],
                ["Coupon", selected.coupon_code ? `${selected.coupon_code} (−${inr(selected.coupon_discount_paise ?? 0)})` : "—"],
                ["Provider", selected.provider],
                ["Provider reference", selected.provider_ref || "—"],
                ["Provider status", selected.provider_status || "—"],
                ["Provider order ID", selected.provider_order_id || "—"],
                ["Provider recharge ID", selected.provider_recharge_id || "—"],
                ["Provider request ID", selected.provider_req_id || "—"],
                ["Submitted", selected.provider_submitted_at ? dateTime(selected.provider_submitted_at) : "—"],
                ["Last checked", selected.provider_checked_at ? dateTime(selected.provider_checked_at) : "—"],
                ["Next check", selected.provider_next_check_at ? dateTime(selected.provider_next_check_at) : "—"],
                ["Completed", selected.completed_at ? dateTime(selected.completed_at) : "—"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-slate-100 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
                  <p className="mt-0.5 break-words text-xs font-medium text-slate-800">{value}</p>
                </div>
              ))}
            </div>

            {selected.provider_message ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Provider message</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{selected.provider_message}</p>
              </div>
            ) : null}

            {selected.failure_reason ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">Failure reason</p>
                <p className="mt-1 text-xs leading-relaxed text-rose-800">{selected.failure_reason}</p>
              </div>
            ) : null}

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex items-start gap-2">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-700" />
                <p className="text-[11px] leading-relaxed text-emerald-800">
                  Failed payments are refunded automatically. A manual refund credits the customer wallet once and is
                  written to the audit log.
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>

      <Modal
        open={refundOpen}
        onClose={() => setRefundOpen(false)}
        title={selected ? `Refund ${inr(selected.payable_paise ?? selected.amount_paise)}?` : "Refund"}
        description="The amount is credited to the customer wallet immediately. This cannot be undone from the console."
        footer={
          <>
            <Button variant="outline" onClick={() => setRefundOpen(false)}>Cancel</Button>
            <Button variant="danger" loading={refunding} onClick={refund}>Refund to wallet</Button>
          </>
        }
      >
        <Field label="Reason (optional)" hint="Shown in the audit log.">
          <Textarea value={refundNote} onChange={(e) => setRefundNote(e.target.value)} placeholder="Biller charged twice…" />
        </Field>
      </Modal>
    </div>
  );
}
