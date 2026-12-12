import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Copy, Image as ImageIcon, Search, Wallet, XCircle } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth, canManage } from "../lib/auth";
import { useToast } from "../lib/toast";
import { dateTime, inr, timeAgo, titleCase } from "../lib/format";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Spinner, TableWrap, Tabs, Textarea } from "../components/ui";

type Row = {
  id: string;
  topup_no: number;
  user_id: string;
  amount_paise: number;
  method: string;
  status: string;
  utr: string | null;
  screenshot_url: string | null;
  utr_submitted_at: string | null;
  note: string | null;
  credited_at: string | null;
  created_at: string;
  profiles?: { phone: string; full_name: string };
};

const TABS = [
  { id: "pending", label: "Pending" },
  { id: "paid", label: "Paid" },
  { id: "rejected", label: "Rejected" },
  { id: "all", label: "All" },
] as const;

export function TopupsPage() {
  const { staff } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("pending");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const [mode, setMode] = useState<"approve" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const canApprove = canManage(staff?.role, "money");

  const load = useCallback(async () => {
    setLoading(true);
    let query = supabase.from("topups").select("*,profiles(phone,full_name)");
    if (tab !== "all") query = query.eq("status", tab);
    const term = search.trim().replaceAll(/[,()]/g, " ").trim();
    if (term) {
      const parts = [`utr.ilike.%${term}%`, `profiles.phone.ilike.%${term}%`, `profiles.full_name.ilike.%${term}%`];
      if (/^\d+$/.test(term)) parts.push(`topup_no.eq.${term}`);
      query = query.or(parts.join(","));
    }
    const { data, error: err } = await query.order("created_at", { ascending: false }).limit(100);
    setLoading(false);
    if (err) setError(err.message);
    else {
      setError(null);
      setRows((data ?? []) as Row[]);
    }
  }, [tab, search]);

  useEffect(() => {
    const t = window.setTimeout(load, 250);
    return () => window.clearTimeout(t);
  }, [load]);

  async function act() {
    if (!selected || !mode) return;
    setSaving(true);
    const rpc = mode === "approve" ? "approve_topup" : "reject_topup";
    const args = mode === "approve"
      ? { p_topup: selected.id, p_note: note || "UTR verified in bank account" }
      : { p_topup: selected.id, p_reason: note || "UTR could not be verified" };
    const { error: err } = await supabase.rpc(rpc, args);
    setSaving(false);
    if (err) {
      push({ title: `Could not ${mode} top-up`, description: err.message, tone: "error" });
      return;
    }
    push({
      title: mode === "approve" ? "Wallet credited" : "Top-up rejected",
      description: `${inr(selected.amount_paise)} · #${selected.topup_no}`,
    });
    setSelected(null);
    setMode(null);
    setNote("");
    load();
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Money in"
        title="Top-ups & UTR review"
        subtitle="Match the UTR against your bank statement before crediting a wallet."
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search UTR, phone or top-up number…" className="pl-9" />
          </div>
          <Tabs tabs={TABS.map((t) => ({ id: t.id, label: t.label }))} active={tab} onChange={setTab} />
        </div>
      </Card>

      {error ? <Card className="mb-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</Card> : null}

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-[11px] leading-relaxed text-amber-900">
        <Wallet size={15} className="mt-0.5 shrink-0" />
        <p>
          A top-up is only money <strong>you have received</strong>. Approving credits the customer wallet immediately.
          Never approve a UTR you cannot see in the bank account — approvals are idempotent and audited.
        </p>
      </div>

      <Card>
        {loading ? (
          <Spinner label="Loading top-ups…" />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Wallet size={20} />} title={tab === "pending" ? "Nothing waiting" : "No top-ups here"} description="New UPI top-ups appear in Pending with their UTR." />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Top-up</th>
                  <th className="px-3 py-3 font-semibold">Customer</th>
                  <th className="px-3 py-3 text-right font-semibold">Amount</th>
                  <th className="px-3 py-3 font-semibold">UTR / method</th>
                  <th className="px-3 py-3 font-semibold">Proof</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-800">#{t.topup_no}</p>
                      <p className="text-[10px] text-slate-400">{timeAgo(t.created_at)}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-xs font-medium text-slate-700">{t.profiles?.full_name || "Customer"}</p>
                      <p className="text-[11px] text-slate-500">{t.profiles?.phone}</p>
                    </td>
                    <td className="px-3 py-3 text-right text-xs font-bold">{inr(t.amount_paise)}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-600">{t.utr || "—"}</span>
                        {t.utr ? (
                          <button
                            onClick={() => {
                              navigator.clipboard?.writeText(t.utr!);
                              push({ title: "UTR copied", tone: "info" });
                            }}
                            className="text-slate-400 hover:text-slate-700"
                          >
                            <Copy size={12} />
                          </button>
                        ) : null}
                      </div>
                      <p className="text-[10px] capitalize text-slate-400">
                        {titleCase(t.method)}
                        {t.utr_submitted_at ? ` · submitted ${timeAgo(t.utr_submitted_at)}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {t.screenshot_url ? (
                        <a
                          href={t.screenshot_url}
                          target="_blank"
                          rel="noreferrer"
                          className="group flex items-center gap-2"
                          title="Open payment screenshot"
                        >
                          <img
                            src={t.screenshot_url}
                            alt={`Payment proof for top-up ${t.topup_no}`}
                            className="h-10 w-10 rounded-lg border border-slate-200 object-cover transition group-hover:border-emerald-400"
                          />
                          <span className="text-[10px] font-semibold text-emerald-700 underline">
                            View
                          </span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <ImageIcon size={13} /> Not uploaded
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3"><Badge status={t.status} /></td>
                    <td className="px-5 py-3">
                      {t.status === "pending" && canApprove ? (
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<XCircle size={13} />}
                            onClick={() => { setSelected(t); setMode("reject"); setNote(""); }}
                          >
                            Reject
                          </Button>
                          <Button
                            size="sm"
                            icon={<CheckCircle2 size={13} />}
                            onClick={() => { setSelected(t); setMode("approve"); setNote(""); }}
                          >
                            Approve
                          </Button>
                        </div>
                      ) : (
                        <p className="text-right text-[11px] text-slate-400">
                          {t.credited_at ? dateTime(t.credited_at) : t.note || "—"}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={Boolean(selected && mode)}
        onClose={() => { setSelected(null); setMode(null); }}
        title={mode === "approve" ? "Credit this top-up?" : "Reject this top-up?"}
        description={selected ? `${selected.profiles?.full_name || "Customer"} · ${inr(selected.amount_paise)} · UTR ${selected.utr || "not submitted"}` : ""}
        footer={
          <>
            <Button variant="outline" onClick={() => { setSelected(null); setMode(null); }}>Cancel</Button>
            <Button
              variant={mode === "reject" ? "danger" : "primary"}
              loading={saving}
              onClick={act}
            >
              {mode === "approve" ? "Credit wallet" : "Reject"}
            </Button>
          </>
        }
      >
        <Field
          label={mode === "approve" ? "Verification note" : "Reason"}
          hint={mode === "approve" ? "e.g. UTR matched in HDFC account" : "Visible to the customer in their top-up record."}
        >
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === "approve" ? "UTR verified…" : "Payment not received…"} />
        </Field>
        {selected?.screenshot_url ? (
          <a
            href={selected.screenshot_url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 block overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            title="Open the full-size payment screenshot"
          >
            <img
              src={selected.screenshot_url}
              alt={`Payment screenshot for top-up ${selected.topup_no}`}
              className="max-h-72 w-full object-contain"
            />
            <span className="block border-t border-slate-200 px-3 py-2 text-[11px] font-semibold text-emerald-700">
              Open full-size screenshot ↗
            </span>
          </a>
        ) : (
          <p className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500">
            <ImageIcon size={14} /> No payment screenshot was uploaded. Verify the UTR directly in your bank account.
          </p>
        )}
        {mode === "approve" ? (
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[11px] leading-relaxed text-emerald-800">
            The wallet will show <strong>{selected ? inr(selected.amount_paise) : ""}</strong> immediately. Approving twice
            cannot double-credit.
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
