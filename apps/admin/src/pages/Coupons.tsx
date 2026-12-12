import { useCallback, useEffect, useState } from "react";
import { Plus, TicketPercent, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { dateOnly, inr, percent, titleCase } from "../lib/format";
import type { Category, Coupon } from "../lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  TableWrap,
  Textarea,
  Toggle,
} from "../components/ui";

type FormState = {
  code: string;
  title: string;
  description: string;
  discount_type: "percent" | "flat";
  percent: string;
  flat: string;
  max_discount: string;
  min_order: string;
  categories: string[];
  max_uses: string;
  per_user_limit: string;
  expires_at: string;
  is_active: boolean;
};

const emptyForm: FormState = {
  code: "",
  title: "",
  description: "",
  discount_type: "percent",
  percent: "10",
  flat: "25",
  max_discount: "50",
  min_order: "99",
  categories: [],
  max_uses: "0",
  per_user_limit: "1",
  expires_at: "",
  is_active: true,
};

export function CouponsPage() {
  const { push } = useToast();
  const [rows, setRows] = useState<Coupon[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Coupon | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [c, cats] = await Promise.all([
      supabase.from("coupons").select("*").order("created_at", { ascending: false }),
      supabase.from("categories").select("*").order("sort_order"),
    ]);
    setLoading(false);
    if (c.error) push({ title: "Could not load coupons", description: c.error.message, tone: "error" });
    setRows((c.data ?? []) as Coupon[]);
    setCategories((cats.data ?? []) as Category[]);
  }, [push]);

  useEffect(() => { load(); }, [load]);

  function startCreate() {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function startEdit(c: Coupon) {
    setEditing(c);
    setForm({
      code: c.code,
      title: c.title,
      description: c.description,
      discount_type: c.discount_type,
      percent: String(c.percent_bps / 100),
      flat: String(c.flat_paise / 100),
      max_discount: String(c.max_discount_paise / 100),
      min_order: String(c.min_order_paise / 100),
      categories: c.categories ?? [],
      max_uses: String(c.max_uses),
      per_user_limit: String(c.per_user_limit),
      expires_at: c.expires_at ? c.expires_at.slice(0, 10) : "",
      is_active: c.is_active,
    });
    setOpen(true);
  }

  async function save() {
    if (!form.code.trim() || !form.title.trim()) {
      push({ title: "Code and title are required", tone: "error" });
      return;
    }
    setSaving(true);
    const payload = {
      code: form.code.trim().toUpperCase(),
      title: form.title.trim(),
      description: form.description.trim(),
      discount_type: form.discount_type,
      percent_bps: Math.round(Number(form.percent || 0) * 100),
      flat_paise: Math.round(Number(form.flat || 0) * 100),
      max_discount_paise: Math.round(Number(form.max_discount || 0) * 100),
      min_order_paise: Math.round(Number(form.min_order || 0) * 100),
      categories: form.categories,
      max_uses: Number(form.max_uses || 0),
      per_user_limit: Math.max(1, Number(form.per_user_limit || 1)),
      expires_at: form.expires_at ? new Date(`${form.expires_at}T23:59:59`).toISOString() : null,
      is_active: form.is_active,
    };
    const { error } = editing
      ? await supabase.from("coupons").update(payload).eq("code", editing.code)
      : await supabase.from("coupons").insert(payload);
    setSaving(false);
    if (error) {
      push({ title: "Could not save coupon", description: error.message, tone: "error" });
      return;
    }
    push({ title: editing ? "Coupon updated" : "Coupon created" });
    setOpen(false);
    load();
  }

  async function toggle(c: Coupon) {
    const { error } = await supabase.from("coupons").update({ is_active: !c.is_active }).eq("code", c.code);
    if (error) push({ title: "Could not update", description: error.message, tone: "error" });
    else {
      push({ title: c.is_active ? "Coupon paused" : "Coupon activated" });
      load();
    }
  }

  async function remove() {
    if (!deleting) return;
    const { error } = await supabase.from("coupons").delete().eq("code", deleting.code);
    if (error) push({ title: "Could not delete", description: error.message, tone: "error" });
    else {
      push({ title: "Coupon deleted" });
      setDeleting(null);
      load();
    }
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Growth"
        title="Coupons & cashback"
        subtitle="Percent or flat offers, limited by service, order value and uses. Discounts are paid as wallet cashback."
        action={<Button size="sm" icon={<Plus size={14} />} onClick={startCreate}>New coupon</Button>}
      />

      <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 text-[11px] leading-relaxed text-sky-900">
        Coupon value is <strong>credited to the wallet after a successful payment</strong>, not deducted from the bill.
        Set the site-wide cashback percentage in Settings.
      </div>

      <Card>
        {loading ? (
          <Spinner label="Loading coupons…" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<TicketPercent size={20} />}
            title="No coupons yet"
            description="Create WELCOME10 or a flat bill offer to drive the first transactions."
            action={<Button size="sm" onClick={startCreate}>Create a coupon</Button>}
          />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Code</th>
                  <th className="px-3 py-3 font-semibold">Offer</th>
                  <th className="px-3 py-3 font-semibold">Rules</th>
                  <th className="px-3 py-3 text-right font-semibold">Used</th>
                  <th className="px-3 py-3 font-semibold">Expires</th>
                  <th className="px-3 py-3 font-semibold">Active</th>
                  <th className="px-5 py-3 text-right font-semibold">Edit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.code} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3">
                      <button onClick={() => startEdit(c)} className="font-mono text-xs font-bold text-slate-900 hover:text-emerald-700">
                        {c.code}
                      </button>
                      <p className="text-[10px] text-slate-400">{c.per_user_limit} per customer</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-xs font-semibold text-slate-800">{c.title}</p>
                      <p className="max-w-[220px] truncate text-[11px] text-slate-500">{c.description}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-xs text-slate-700">
                        {c.discount_type === "percent" ? `${percent(c.percent_bps)} off` : `${inr(c.flat_paise)} off`}
                        {c.max_discount_paise ? ` up to ${inr(c.max_discount_paise)}` : ""}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        min {inr(c.min_order_paise)} · {c.categories.length ? c.categories.map(titleCase).join(", ") : "all services"}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-xs text-slate-600">
                      {c.used_count}{c.max_uses ? ` / ${c.max_uses}` : ""}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-slate-500">{c.expires_at ? dateOnly(c.expires_at) : "No expiry"}</td>
                    <td className="px-3 py-3">
                      <Toggle checked={c.is_active} onChange={() => toggle(c)} />
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(c)}>Edit</Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeleting(c)} className="text-rose-600 hover:bg-rose-50">
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.code}` : "New coupon"}
        description="The discount is added to the wallet after a successful order."
        width="max-w-2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={save}>{editing ? "Save changes" : "Create coupon"}</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code">
            <Input value={form.code} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="WELCOME10" />
          </Field>
          <Field label="Title">
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="10% off your first bill" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description">
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Up to ₹50 off on payments above ₹99" />
            </Field>
          </div>
          <Field label="Discount type">
            <Select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value as "percent" | "flat" })}>
              <option value="percent">Percentage</option>
              <option value="flat">Flat amount</option>
            </Select>
          </Field>
          {form.discount_type === "percent" ? (
            <Field label="Percent off (%)">
              <Input type="number" min="1" max="100" value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} />
            </Field>
          ) : (
            <Field label="Flat off (₹)">
              <Input type="number" min="1" value={form.flat} onChange={(e) => setForm({ ...form, flat: e.target.value })} />
            </Field>
          )}
          <Field label="Max discount (₹)" hint="0 = no cap">
            <Input type="number" min="0" value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: e.target.value })} />
          </Field>
          <Field label="Minimum order (₹)">
            <Input type="number" min="0" value={form.min_order} onChange={(e) => setForm({ ...form, min_order: e.target.value })} />
          </Field>
          <Field label="Total uses" hint="0 = unlimited">
            <Input type="number" min="0" value={form.max_uses} onChange={(e) => setForm({ ...form, max_uses: e.target.value })} />
          </Field>
          <Field label="Uses per customer">
            <Input type="number" min="1" value={form.per_user_limit} onChange={(e) => setForm({ ...form, per_user_limit: e.target.value })} />
          </Field>
          <Field label="Expires on" hint="Leave blank for no expiry">
            <Input type="date" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} />
          </Field>
          <div className="flex items-end pb-2">
            <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active" />
          </div>
          <div className="sm:col-span-2">
            <p className="mb-2 text-xs font-semibold text-slate-700">Applies to</p>
            <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.categories.length === 0}
                  onChange={() => setForm({ ...form, categories: [] })}
                />
                All services
              </label>
              {categories.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.categories.includes(c.id)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        categories: e.target.checked
                          ? [...form.categories, c.id]
                          : form.categories.filter((x) => x !== c.id),
                      })
                    }
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.code}?`}
        description="Existing redemptions stay in history. The code stops working immediately."
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" onClick={remove}>Delete coupon</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">This cannot be undone.</p>
      </Modal>
    </div>
  );
}
