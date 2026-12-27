import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth, canManage } from "../lib/auth";
import { useToast } from "../lib/toast";
import { dateTime, inr, statusMeta, titleCase } from "../lib/format";
import type { AdminOrder, AdminUser, WalletLedgerEntry } from "../lib/types";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  TableWrap,
  Textarea,
} from "../components/ui";

export function UserDetailPage() {
  const { id } = useParams();
  const { staff } = useAuth();
  const { push } = useToast();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [direction, setDirection] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [blockReason, setBlockReason] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const [u, l, o] = await Promise.all([
      supabase.from("admin_users").select("*").eq("id", id).maybeSingle(),
      supabase.from("admin_wallet_ledger").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(25),
      supabase.from("admin_orders").select("*").eq("user_id", id).neq("status", "failed").order("created_at", { ascending: false }).limit(15),
    ]);
    setLoading(false);
    if (u.error) {
      setError(u.error.message);
      return;
    }
    setError(null);
    setUser(u.data as AdminUser);
    setLedger((l.data ?? []) as WalletLedgerEntry[]);
    setOrders((o.data ?? []) as AdminOrder[]);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const canEdit = canManage(staff?.role, "money");

  async function adjust() {
    if (!id) return;
    const rupees = Number(amount);
    if (!Number.isFinite(rupees) || rupees <= 0) {
      push({ title: "Enter a valid amount", tone: "error" });
      return;
    }
    setSaving(true);
    const delta = Math.round(rupees * 100) * (direction === "credit" ? 1 : -1);
    const { error: err } = await supabase.rpc("admin_adjust_wallet", {
      p_user: id,
      p_delta: delta,
      p_note: note.trim() || `${direction} by staff`,
    });
    setSaving(false);
    if (err) {
      push({ title: "Could not adjust wallet", description: err.message, tone: "error" });
      return;
    }
    setAdjustOpen(false);
    setAmount("");
    setNote("");
    push({ title: "Wallet updated", description: `${inr(Math.abs(delta))} ${direction === "credit" ? "credited" : "debited"}.` });
    load();
  }

  async function resetTpin() {
    if (!id) return;
    setSaving(true);
    const { error: err } = await supabase.rpc("admin_reset_tpin", { p_user: id });
    setSaving(false);
    if (err) {
      push({ title: "Could not reset TPIN", description: err.message, tone: "error" });
      return;
    }
    setResetOpen(false);
    push({ title: "TPIN reset", description: "The customer will set a new TPIN on their next payment." });
  }

  async function changeStatus(next: "active" | "blocked") {
    if (!id) return;
    setSaving(true);
    const { error: err } = await supabase.rpc("admin_set_user_status", {
      p_user: id,
      p_status: next,
      p_reason: next === "blocked" ? blockReason || "Blocked by staff" : null,
    });
    setSaving(false);
    if (err) {
      push({ title: "Could not update status", description: err.message, tone: "error" });
      return;
    }
    setStatusOpen(false);
    setBlockReason("");
    push({ title: next === "blocked" ? "Customer blocked" : "Customer reactivated" });
    load();
  }

  if (loading) return <Spinner label="Loading profile…" />;
  if (!user) {
    return (
      <Card>
        <EmptyState title="Customer not found" description={error ?? "This profile may have been deleted."} />
      </Card>
    );
  }

  const meta = statusMeta(user.status);

  return (
    <div className="animate-fade-up">
      <Link to="/users" className="mb-4 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
        <ArrowLeft size={14} /> Back to customers
      </Link>

      <PageHeader
        eyebrow="Customer profile"
        title={user.full_name || "Unnamed customer"}
        subtitle={`${user.phone} · joined ${dateTime(user.created_at)}`}
        action={
          canEdit ? (
            <>
              <Button variant="outline" size="sm" icon={<Wallet size={14} />} onClick={() => setAdjustOpen(true)}>
                Adjust wallet
              </Button>
              <Button variant="outline" size="sm" icon={<KeyRound size={14} />} onClick={() => setResetOpen(true)}>
                Reset TPIN
              </Button>
              {user.status === "active" ? (
                <Button variant="danger" size="sm" icon={<Ban size={14} />} onClick={() => setStatusOpen(true)}>
                  Block
                </Button>
              ) : (
                <Button size="sm" icon={<CheckCircle2 size={14} />} onClick={() => changeStatus("active")}>
                  Reactivate
                </Button>
              )}
            </>
          ) : null
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Account" subtitle="Identity and wallet snapshot" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-900 p-4 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Wallet balance</p>
                <p className="mt-1 text-3xl font-extrabold">{inr(user.balance_paise)}</p>
                <p className="mt-1 text-[11px] text-slate-400">{user.orders_count} lifetime orders</p>
              </div>
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Phone size={14} className="text-slate-400" /> {user.phone}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <KeyRound size={14} className="text-slate-400" /> Referral code <span className="font-mono">{user.referral_code}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Mail size={14} className="text-slate-400" /> {user.email || "No email"}
                </div>
                <div className="flex items-center gap-2">
                  <Badge status={user.status} />
                  <span className="text-[11px] text-slate-500">{meta.label}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-px border-t border-slate-100 bg-slate-100">
              <div className="bg-white p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Lifetime paid</p>
                <p className="mt-1 text-sm font-bold">{inr(user.lifetime_paise)}</p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Last sign-in</p>
                <p className="mt-1 text-sm font-bold">{user.last_login_at ? dateTime(user.last_login_at) : "—"}</p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Recent orders"
              subtitle="Latest 15 payments"
              action={<Link to={`/orders?q=${user.phone}`} className="text-xs font-semibold text-emerald-700 hover:underline">All orders</Link>}
            />
            {orders.length ? (
              <TableWrap>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-[10px] uppercase tracking-wide text-slate-400">
                      <th className="px-5 py-2.5 font-semibold">Order</th>
                      <th className="px-3 py-2.5 font-semibold">Service</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                      <th className="px-5 py-2.5 text-right font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id} className="border-b border-slate-50 last:border-0">
                        <td className="px-5 py-2.5">
                          <p className="text-xs font-semibold">#{o.order_no}</p>
                          <p className="text-[10px] text-slate-400">{dateTime(o.created_at)}</p>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">{o.category_name}</td>
                        <td className="px-3 py-2.5 text-right text-xs font-bold">{inr(o.amount_paise)}</td>
                        <td className="px-5 py-2.5 text-right"><Badge status={o.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <EmptyState title="No orders yet" />
            )}
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Wallet ledger"
            subtitle="Newest 25 entries"
            action={<Button variant="ghost" size="sm" icon={<RefreshCw size={13} />} onClick={load}>Refresh</Button>}
          />
          {ledger.length ? (
            <div className="divide-y divide-slate-50">
              {ledger.map((l) => {
                const positive = l.delta_paise > 0;
                return (
                  <div key={l.id} className="flex items-start justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold capitalize text-slate-800">{titleCase(l.entry_type)}</p>
                      <p className="truncate text-[11px] text-slate-500">{l.note || l.reference_type}</p>
                      <p className="text-[10px] text-slate-400">{dateTime(l.created_at)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-xs font-bold ${positive ? "text-emerald-600" : "text-rose-600"}`}>
                        {positive ? "+" : "−"}{inr(Math.abs(l.delta_paise))}
                      </p>
                      <p className="text-[10px] text-slate-400">bal {inr(l.balance_after_paise)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState title="No wallet activity" description="Top-ups, payments, cashback and refunds will show here." />
          )}
        </Card>
      </div>

      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Adjust wallet"
        description="Creates a ledger entry. Use for verified refunds and corrections only."
        footer={
          <>
            <Button variant="outline" onClick={() => setAdjustOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={adjust}>Apply adjustment</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={direction} onChange={(e) => setDirection(e.target.value as "credit" | "debit")}>
                <option value="credit">Credit (add)</option>
                <option value="debit">Debit (remove)</option>
              </Select>
            </Field>
            <Field label="Amount (₹)">
              <Input type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" />
            </Field>
          </div>
          <Field label="Note" hint="Required for the audit trail.">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Refund for order #123" />
          </Field>
          <p className="rounded-lg bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
            Current balance: <span className="font-semibold text-slate-800">{inr(user.balance_paise)}</span>. A debit
            cannot take the wallet below zero.
          </p>
        </div>
      </Modal>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset payment TPIN?"
        description="The customer's 4-digit TPIN will be cleared. They will be asked to set a new one on their next payment."
        footer={
          <>
            <Button variant="outline" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={resetTpin} icon={<KeyRound size={14} />}>Reset TPIN</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">Confirm for {user.phone}.</p>
      </Modal>

      <Modal
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Block this customer?"
        description="They cannot sign in or pay while blocked. Their wallet balance stays intact."
        footer={
          <>
            <Button variant="outline" onClick={() => setStatusOpen(false)}>Cancel</Button>
            <Button variant="danger" loading={saving} onClick={() => changeStatus("blocked")}>Block customer</Button>
          </>
        }
      >
        <Field label="Reason" hint="Stored on the profile for the support team.">
          <Textarea value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Fraud investigation…" />
        </Field>
      </Modal>
    </div>
  );
}
