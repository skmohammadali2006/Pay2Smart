import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { callStaffFunction, type BalanceResponse } from "../lib/functions";
import { useToast } from "../lib/toast";
import { useAuth } from "../lib/auth";
import { inr, percent, titleCase } from "../lib/format";
import type { Biller, Category, Circle, Operator, Plan } from "../lib/types";
import {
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
  Tabs,
  Textarea,
  Toggle,
} from "../components/ui";

type TabId = "categories" | "billers" | "plans" | "operators" | "circles";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "categories", label: "Categories" },
  { id: "billers", label: "Billers" },
  { id: "plans", label: "Plans" },
  { id: "operators", label: "Operators" },
  { id: "circles", label: "Circles" },
];

export function CatalogPage() {
  const [tab, setTab] = useState<TabId>("categories");
  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Catalogue"
        title="Services, billers and plans"
        subtitle="Manage categories, billers, operators and plans. Inactive items are hidden. Coming soon items stay visible but cannot be purchased."
      />
      <div className="mb-4">
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
      </div>
      {tab === "categories" ? <CategoriesTab /> : null}
      {tab === "billers" ? <BillersTab /> : null}
      {tab === "plans" ? <PlansTab /> : null}
      {tab === "operators" ? <OperatorsTab /> : null}
      {tab === "circles" ? <CirclesTab /> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */
const emptyCategory: Category = {
  id: "", name: "", group_name: "Recharge", kind: "biller", icon: "receipt",
  badge: null, tagline: "", input_label: "Customer number", input_hint: "",
  input_type: "text", commission_bps: 150, sort_order: 0, is_active: true, is_coming_soon: false,
};

function CategoriesTab() {
  const { push } = useToast();
  const { staff } = useAuth();
  const canDeleteCategory = staff?.role === "admin";
  const [rows, setRows] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<{ orders: number; billers: number; operators: number; plans: number } | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("categories").select("*").order("sort_order");
    setLoading(false);
    if (error) push({ title: "Could not load categories", description: error.message, tone: "error" });
    setRows((data ?? []) as Category[]);
  }, [push]);

  useEffect(() => { load(); }, [load]);

  const filtered = rows.filter((r) =>
    `${r.name} ${r.id} ${r.group_name}`.toLowerCase().includes(search.toLowerCase()),
  );

  async function save() {
    if (!form) return;
    if (!form.id.trim() || !form.name.trim()) {
      push({ title: "ID and name are required", tone: "error" });
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      id: form.id.trim().toLowerCase(),
      badge: form.badge?.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const exists = rows.some((r) => r.id === payload.id);
    const { error } = exists
      ? await supabase.from("categories").update(payload).eq("id", payload.id)
      : await supabase.from("categories").insert(payload);
    setSaving(false);
    if (error) push({ title: "Could not save", description: error.message, tone: "error" });
    else {
      push({ title: exists ? "Category updated" : "Category created" });
      setForm(null);
      load();
    }
  }

  async function toggle(row: Category) {
    const { error } = await supabase.from("categories").update({ is_active: !row.is_active }).eq("id", row.id);
    if (error) push({ title: "Could not update", description: error.message, tone: "error" });
    else load();
  }

  async function toggleComingSoon(row: Category) {
    const { error } = await supabase.from("categories").update({ is_coming_soon: !row.is_coming_soon, is_active: row.is_coming_soon ? row.is_active : true }).eq("id", row.id);
    if (error) push({ title: "Could not update Coming soon status", description: error.message, tone: "error" });
    else load();
  }

  async function prepareDelete(row: Category) {
    setDeleting(row);
    setDeleteImpact(null);
    setDeleteError(null);
    setDeleteLoading(true);
    try {
      const [orders, billers, operators] = await Promise.all([
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("category_id", row.id),
        supabase.from("billers").select("id", { count: "exact", head: true }).eq("category_id", row.id),
        supabase.from("operators").select("code").eq("category_id", row.id),
      ]);
      const failed = orders.error || billers.error || operators.error;
      if (failed) throw failed;
      const operatorCodes = (operators.data ?? []).map((item) => item.code);
      let plans = 0;
      if (operatorCodes.length) {
        const result = await supabase.from("plans").select("id", { count: "exact", head: true }).in("operator_code", operatorCodes);
        if (result.error) throw result.error;
        plans = result.count ?? 0;
      }
      setDeleteImpact({
        orders: orders.count ?? 0,
        billers: billers.count ?? 0,
        operators: operatorCodes.length,
        plans,
      });
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not check category dependencies.");
    } finally {
      setDeleteLoading(false);
    }
  }

  async function removeCategory() {
    if (!deleting || !canDeleteCategory || !deleteImpact || deleteImpact.orders > 0) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const { count, error: countError } = await supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("category_id", deleting.id);
      if (countError) throw countError;
      if ((count ?? 0) > 0) {
        setDeleteImpact({ ...deleteImpact, orders: count ?? 0 });
        throw new Error("This category now has order history and cannot be deleted. Set it inactive instead.");
      }
      const { error } = await supabase.from("categories").delete().eq("id", deleting.id);
      if (error) throw error;
      push({ title: "Category deleted", description: "Linked billers, operators and plans were removed. Historical orders are preserved." });
      setDeleting(null);
      setDeleteImpact(null);
      load();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete category.");
    } finally {
      setDeleteLoading(false);
    }
  }

  return (
    <>
      <Card className="mb-3 flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search categories…" className="pl-9" />
        </div>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => setForm({ ...emptyCategory })}>Add category</Button>
      </Card>

      <Card>
        {loading ? <Spinner /> : filtered.length === 0 ? <EmptyState title="No categories" /> : (
          <TableWrap>
            <table className="w-full min-w-[880px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Service</th>
                  <th className="px-3 py-3 font-semibold">Group</th>
                  <th className="px-3 py-3 font-semibold">Type</th>
                  <th className="px-3 py-3 text-right font-semibold">Commission</th>
                  <th className="px-3 py-3 font-semibold">Badge</th>
                  <th className="px-3 py-3 font-semibold">Active</th>
                  <th className="px-3 py-3 font-semibold">Coming soon</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-800">{c.name}</p>
                      <p className="font-mono text-[10px] text-slate-400">{c.id}</p>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">{c.group_name}</td>
                    <td className="px-3 py-3 text-xs capitalize text-slate-600">{c.kind}</td>
                    <td className="px-3 py-3 text-right text-xs">{percent(c.commission_bps)}</td>
                    <td className="px-3 py-3 text-xs text-slate-500">{c.badge || "—"}</td>
                    <td className="px-3 py-3"><Toggle checked={c.is_active} onChange={() => toggle(c)} /></td>
                    <td className="px-3 py-3"><Toggle checked={c.is_coming_soon} onChange={() => toggleComingSoon(c)} /></td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setForm({ ...c })} aria-label={`Edit ${c.name}`}><Pencil size={13} /></Button>
                        {canDeleteCategory ? <Button variant="ghost" size="sm" className="text-rose-600 hover:bg-rose-50" onClick={() => prepareDelete(c)} aria-label={`Delete ${c.name}`}><Trash2 size={13} />Delete</Button> : null}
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
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form && rows.some((r) => r.id === form.id) ? `Edit ${form.name}` : "New category"}
        width="max-w-2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button loading={saving} onClick={save}>Save category</Button>
          </>
        }
      >
        {form ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ID (slug)" hint="Cannot change after creation">
              <Input value={form.id} disabled={rows.some((r) => r.id === form.id)} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="electricity" />
            </Field>
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Group">
              <Select value={form.group_name} onChange={(e) => setForm({ ...form, group_name: e.target.value })}>
                {["Recharge", "Daily need bills", "Travel & gifts", "Housing & societies", "Others"].map((g) => <option key={g}>{g}</option>)}
              </Select>
            </Field>
            <Field label="Flow type">
              <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Category["kind"] })}>
                <option value="plan">Plan based (mobile / DTH)</option>
                <option value="biller">Biller based</option>
                <option value="amount">Amount only</option>
              </Select>
            </Field>
            <Field label="Icon (lucide name)">
              <Input value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} placeholder="zap" />
            </Field>
            <Field label="Badge" hint="Shown on the home service tile. Leave blank for no badge.">
              <Input
                value={form.badge ?? ""}
                maxLength={40}
                placeholder="e.g. Upto 4% Cashback"
                onChange={(e) => setForm({ ...form, badge: e.target.value || null })}
              />
            </Field>
            <Field label="Commission (%)" hint="Platform margin on the bill amount">
              <Input type="number" step="0.01" value={form.commission_bps / 100} onChange={(e) => setForm({ ...form, commission_bps: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Sort order">
              <Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Tagline">
                <Textarea value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="min-h-16" />
              </Field>
            </div>
            <Field label="Input label">
              <Input value={form.input_label} onChange={(e) => setForm({ ...form, input_label: e.target.value })} />
            </Field>
            <Field label="Input hint">
              <Input value={form.input_hint} onChange={(e) => setForm({ ...form, input_hint: e.target.value })} />
            </Field>
            <Field label="Input type">
              <Select value={form.input_type} onChange={(e) => setForm({ ...form, input_type: e.target.value })}>
                {["text", "mobile", "number", "vehicle"].map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <div className="flex flex-wrap items-end gap-5 pb-2">
              <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active in app" />
              <Toggle checked={form.is_coming_soon} onChange={(v) => setForm({ ...form, is_coming_soon: v, is_active: v ? true : form.is_active })} label="Coming soon" />
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => { setDeleting(null); setDeleteImpact(null); setDeleteError(null); }}
        title={deleting ? `Delete category: ${deleting.name}?` : "Delete category"}
        description="Permanent deletion is available to admins only. Historical orders are never deleted."
        footer={
          <>
            <Button variant="outline" onClick={() => { setDeleting(null); setDeleteImpact(null); setDeleteError(null); }}>Cancel</Button>
            <Button variant="danger" loading={deleteLoading} disabled={!deleteImpact || deleteImpact.orders > 0 || deleteLoading} onClick={removeCategory}>Delete category</Button>
          </>
        }
      >
        {deleteLoading && !deleteImpact ? <Spinner label="Checking category dependencies…" /> : null}
        {deleteImpact ? (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">Linked catalogue entries are removed with the category.</p>
            <dl className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3">
              <div><dt className="text-xs text-slate-500">Historical orders</dt><dd className="font-semibold">{deleteImpact.orders}</dd></div>
              <div><dt className="text-xs text-slate-500">Billers to remove</dt><dd className="font-semibold">{deleteImpact.billers}</dd></div>
              <div><dt className="text-xs text-slate-500">Operators to remove</dt><dd className="font-semibold">{deleteImpact.operators}</dd></div>
              <div><dt className="text-xs text-slate-500">Plans to remove</dt><dd className="font-semibold">{deleteImpact.plans}</dd></div>
            </dl>
            {deleteImpact.orders > 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                This category has order history and cannot be deleted. Turn it inactive instead. Order and financial records remain intact.
              </div>
            ) : (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                This cannot be undone. The linked billers, operators and plans listed above will be deleted. No historical orders are linked to this category.
              </div>
            )}
          </div>
        ) : null}
        {deleteError ? <p className="mt-3 text-xs text-rose-700">{deleteError}</p> : null}
      </Modal>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Billers                                                                    */
/* -------------------------------------------------------------------------- */
const emptyBiller: Biller = {
  id: "", category_id: "electricity", code: "", name: "", short_name: "", state: "All India",
  provider_code: "",
  supports_fetch: true, min_amount_paise: 1000, max_amount_paise: 5000000,
  commission_bps: null, is_active: true, is_coming_soon: false, sort_order: 0,
};

function BillersTab() {
  const { push } = useToast();
  const [rows, setRows] = useState<Biller[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Biller | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 100;

  const load = useCallback(async () => {
    setLoading(true);
    const loadAllBillers = async () => {
      const all: Biller[] = [];
      const chunkSize = 1000;
      for (let offset = 0; ; offset += chunkSize) {
        const { data, error } = await supabase
          .from("billers")
          .select("*")
          .order("sort_order")
          .order("id")
          .range(offset, offset + chunkSize - 1);
        if (error) return { data: null as Biller[] | null, error };
        const batch = (data ?? []) as Biller[];
        all.push(...batch);
        if (batch.length < chunkSize) break;
      }
      return { data: all, error: null };
    };

    const [b, c] = await Promise.all([
      loadAllBillers(),
      supabase.from("categories").select("*").order("sort_order"),
    ]);
    setLoading(false);
    if (b.error) {
      push({ title: "Could not load billers", description: b.error.message, tone: "error" });
      return;
    }
    if (c.error) push({ title: "Could not load categories", description: c.error.message, tone: "error" });
    setRows(b.data ?? []);
    setCategories((c.data ?? []) as Category[]);
    setPage(0);
  }, [push]);

  useEffect(() => { load(); }, [load]);

  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const filtered = rows.filter((r) =>
    (!category || r.category_id === category) &&
    `${r.name} ${r.code} ${r.provider_code ?? ""} ${r.state}`.toLowerCase().includes(search.toLowerCase()),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visibleRows = filtered.slice(page * pageSize, (page + 1) * pageSize);

  async function save() {
    if (!form) return;
    if (!form.code.trim() || !form.name.trim()) {
      push({ title: "Code and name are required", tone: "error" });
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      id: form.id || crypto.randomUUID(),
      code: form.code.trim().toLowerCase(),
      provider_code: form.provider_code?.trim() || null,
    };
    const exists = Boolean(form.id);
    const { error } = exists
      ? await supabase.from("billers").update(payload).eq("id", form.id)
      : await supabase.from("billers").insert(payload);
    setSaving(false);
    if (error) push({ title: "Could not save biller", description: error.message, tone: "error" });
    else {
      push({ title: exists ? "Biller updated" : "Biller created" });
      setForm(null);
      load();
    }
  }

  async function toggle(row: Biller) {
    const { error } = await supabase.from("billers").update({ is_active: !row.is_active }).eq("id", row.id);
    if (error) push({ title: "Could not update", description: error.message, tone: "error" });
    else load();
  }

  async function toggleComingSoon(row: Biller) {
    const { error } = await supabase.from("billers").update({ is_coming_soon: !row.is_coming_soon, is_active: row.is_coming_soon ? row.is_active : true }).eq("id", row.id);
    if (error) push({ title: "Could not update Coming soon status", description: error.message, tone: "error" });
    else load();
  }

  return (
    <>
      <Card className="mb-3 flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Search by service, biller or ZivPe code…" className="pl-9" />
        </div>
        <Select value={category} onChange={(e) => { setCategory(e.target.value); setPage(0); }} className="w-auto min-w-[170px]">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => setForm({ ...emptyBiller, category_id: category || "electricity", id: "" })}>Add biller</Button>
      </Card>

      <Card>
        {loading ? <Spinner /> : filtered.length === 0 ? <EmptyState title="No billers match" /> : (
          <TableWrap>
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Biller</th>
                  <th className="px-3 py-3 font-semibold">Category</th>
                  <th className="px-3 py-3 font-semibold">State</th>
                  <th className="px-3 py-3 font-semibold">ZivPe code</th>
                  <th className="px-3 py-3 font-semibold">Bill fetch</th>
                  <th className="px-3 py-3 text-right font-semibold">Commission</th>
                  <th className="px-3 py-3 font-semibold">Active</th>
                  <th className="px-3 py-3 font-semibold">Coming soon</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((b) => (
                  <tr key={b.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-800">{b.name}</p>
                      <p className="font-mono text-[10px] text-slate-400">{b.code}</p>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">{catName.get(b.category_id) ?? b.category_id}</td>
                    <td className="px-3 py-3 text-xs text-slate-600">{b.state}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-600">{b.provider_code || <span className="text-slate-300">—</span>}</td>
                    <td className="px-3 py-3 text-xs text-slate-600">{b.supports_fetch ? "Yes" : "Amount only"}</td>
                    <td className="px-3 py-3 text-right text-xs">{b.commission_bps == null ? <span className="text-slate-400">Category</span> : percent(b.commission_bps)}</td>
                    <td className="px-3 py-3"><Toggle checked={b.is_active} onChange={() => toggle(b)} /></td>
                    <td className="px-3 py-3"><Toggle checked={b.is_coming_soon} onChange={() => toggleComingSoon(b)} /></td>
                    <td className="px-5 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => setForm({ ...b })}><Pencil size={13} /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      {!loading && filtered.length > 0 ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs text-slate-500">
            Showing {page * pageSize + 1}–{Math.min((page + 1) * pageSize, filtered.length)} of {filtered.length.toLocaleString("en-IN")} billers
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>Previous</Button>
            <span className="min-w-20 text-center text-xs text-slate-500">Page {page + 1} of {pageCount}</span>
            <Button variant="outline" size="sm" disabled={page + 1 >= pageCount} onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}>Next</Button>
          </div>
        </div>
      ) : null}
      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form?.id ? `Edit ${form.name}` : "New biller"}
        width="max-w-2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button loading={saving} onClick={save}>Save biller</Button>
          </>
        }
      >
        {form ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category">
              <Select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Biller code" hint="Internal catalogue code">
              <Input value={form.code} disabled={Boolean(form.id)} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </Field>
            <Field label="ZivPe operator code" hint="operator_code from ZivPe bill_operators / Operator Codes. Blank disables live payments for this biller.">
              <Input value={form.provider_code ?? ""} onChange={(e) => setForm({ ...form, provider_code: e.target.value })} placeholder="510" />
            </Field>
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Short name">
              <Input value={form.short_name} onChange={(e) => setForm({ ...form, short_name: e.target.value })} />
            </Field>
            <Field label="State">
              <Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
            </Field>
            <Field label="Commission override (%)" hint="Blank = use category rate">
              <Input
                type="number"
                step="0.01"
                value={form.commission_bps == null ? "" : form.commission_bps / 100}
                onChange={(e) => setForm({ ...form, commission_bps: e.target.value === "" ? null : Math.round(Number(e.target.value) * 100) })}
              />
            </Field>
            <Field label="Minimum (₹)">
              <Input type="number" value={form.min_amount_paise / 100} onChange={(e) => setForm({ ...form, min_amount_paise: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Maximum (₹)">
              <Input type="number" value={form.max_amount_paise / 100} onChange={(e) => setForm({ ...form, max_amount_paise: Math.round(Number(e.target.value) * 100) })} />
            </Field>
            <Field label="Sort order">
              <Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} />
            </Field>
            <div className="space-y-3 pb-2">
              <Toggle checked={form.supports_fetch} onChange={(v) => setForm({ ...form, supports_fetch: v })} label="Bill fetch supported" />
              <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active" />
              <Toggle checked={form.is_coming_soon} onChange={(v) => setForm({ ...form, is_coming_soon: v, is_active: v ? true : form.is_active })} label="Coming soon" />
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Plans                                                                      */
/* -------------------------------------------------------------------------- */
type PlanForm = {
  id?: number;
  operator_code: string;
  circle_code: string;
  amount: string;
  plan_type: string;
  validity_label: string;
  data_label: string;
  description: string;
  is_popular: boolean;
  is_active: boolean;
  is_coming_soon: boolean;
  sort_order: string;
};

function PlansTab() {
  const { push } = useToast();
  const [rows, setRows] = useState<Plan[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [circles, setCircles] = useState<Circle[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<PlanForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [operator, setOperator] = useState("jio");
  const [deleting, setDeleting] = useState<Plan | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [p, o, c] = await Promise.all([
      supabase.from("plans").select("*").eq("operator_code", operator).order("amount_paise"),
      supabase.from("operators").select("*").order("sort_order"),
      supabase.from("circles").select("*").order("sort_order"),
    ]);
    setLoading(false);
    if (p.error) push({ title: "Could not load plans", description: p.error.message, tone: "error" });
    setRows((p.data ?? []) as Plan[]);
    setOperators((o.data ?? []) as Operator[]);
    setCircles((c.data ?? []) as Circle[]);
  }, [operator, push]);

  useEffect(() => { load(); }, [load]);

  function startEdit(p: Plan) {
    setForm({
      id: p.id, operator_code: p.operator_code, circle_code: p.circle_code ?? "",
      amount: String(p.amount_paise / 100), plan_type: p.plan_type,
      validity_label: p.validity_label, data_label: p.data_label,
      description: p.description, is_popular: p.is_popular, is_active: p.is_active, is_coming_soon: p.is_coming_soon,
      sort_order: String(p.sort_order),
    });
  }

  function startCreate() {
    setForm({
      operator_code: operator, circle_code: "", amount: "", plan_type: operator === "tata_play" ? "dth" : "prepaid",
      validity_label: "28 days", data_label: "", description: "", is_popular: false, is_active: true, is_coming_soon: false, sort_order: "0",
    });
  }

  async function save() {
    if (!form) return;
    const paise = Math.round(Number(form.amount) * 100);
    if (!paise || paise <= 0) {
      push({ title: "Enter a valid amount", tone: "error" });
      return;
    }
    setSaving(true);
    const payload = {
      operator_code: form.operator_code,
      circle_code: form.circle_code || null,
      amount_paise: paise,
      plan_type: form.plan_type,
      validity_label: form.validity_label,
      data_label: form.data_label,
      description: form.description,
      is_popular: form.is_popular,
      is_active: form.is_active,
      is_coming_soon: form.is_coming_soon,
      sort_order: Number(form.sort_order || 0),
    };
    const { error } = form.id
      ? await supabase.from("plans").update(payload).eq("id", form.id)
      : await supabase.from("plans").insert(payload);
    setSaving(false);
    if (error) push({ title: "Could not save plan", description: error.message, tone: "error" });
    else {
      push({ title: form.id ? "Plan updated" : "Plan added" });
      setForm(null);
      load();
    }
  }

  async function toggle(row: Plan) {
    const { error } = await supabase.from("plans").update({ is_active: !row.is_active }).eq("id", row.id);
    if (error) push({ title: "Could not update", description: error.message, tone: "error" });
    else load();
  }

  async function toggleComingSoon(row: Plan) {
    const { error } = await supabase.from("plans").update({ is_coming_soon: !row.is_coming_soon, is_active: row.is_coming_soon ? row.is_active : true }).eq("id", row.id);
    if (error) push({ title: "Could not update Coming soon status", description: error.message, tone: "error" });
    else load();
  }

  async function remove() {
    if (!deleting) return;
    const { error } = await supabase.from("plans").delete().eq("id", deleting.id);
    if (error) push({ title: "Could not delete plan", description: error.message, tone: "error" });
    else {
      push({ title: "Plan deleted" });
      setDeleting(null);
      load();
    }
  }

  return (
    <>
      <Card className="mb-3 flex flex-wrap items-center gap-2 p-3">
        <Select value={operator} onChange={(e) => setOperator(e.target.value)} className="w-auto min-w-[180px]">
          {operators.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
        </Select>
        <span className="text-xs text-slate-500">{rows.length} plans</span>
        <Button size="sm" icon={<Plus size={14} />} onClick={startCreate} className="ml-auto">Add plan</Button>
      </Card>

      <Card>
        {loading ? <Spinner /> : rows.length === 0 ? <EmptyState title="No plans for this operator" action={<Button size="sm" onClick={startCreate}>Add the first plan</Button>} /> : (
          <TableWrap>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Amount</th>
                  <th className="px-3 py-3 font-semibold">Type</th>
                  <th className="px-3 py-3 font-semibold">Validity</th>
                  <th className="px-3 py-3 font-semibold">Benefit</th>
                  <th className="px-3 py-3 text-center font-semibold">Popular</th>
                  <th className="px-3 py-3 font-semibold">Active</th>
                  <th className="px-3 py-3 font-semibold">Coming soon</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3 text-xs font-bold">{inr(p.amount_paise)}</td>
                    <td className="px-3 py-3 text-xs capitalize text-slate-600">{p.plan_type}</td>
                    <td className="px-3 py-3 text-xs text-slate-600">{p.validity_label}</td>
                    <td className="px-3 py-3">
                      <p className="max-w-[300px] truncate text-xs text-slate-700">{p.data_label}</p>
                      <p className="max-w-[300px] truncate text-[10px] text-slate-400">{p.description}</p>
                    </td>
                    <td className="px-3 py-3 text-center text-xs">{p.is_popular ? "★" : "—"}</td>
                    <td className="px-3 py-3"><Toggle checked={p.is_active} onChange={() => toggle(p)} /></td>
                    <td className="px-3 py-3"><Toggle checked={p.is_coming_soon} onChange={() => toggleComingSoon(p)} /></td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(p)}><Pencil size={13} /></Button>
                        <Button variant="ghost" size="sm" className="text-rose-600 hover:bg-rose-50" onClick={() => setDeleting(p)}><Trash2 size={13} /></Button>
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
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form?.id ? "Edit plan" : "New plan"}
        width="max-w-2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button loading={saving} onClick={save}>Save plan</Button>
          </>
        }
      >
        {form ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Operator">
              <Select value={form.operator_code} onChange={(e) => setForm({ ...form, operator_code: e.target.value })}>
                {operators.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
              </Select>
            </Field>
            <Field label="Circle" hint="Blank = all circles">
              <Select value={form.circle_code} onChange={(e) => setForm({ ...form, circle_code: e.target.value })}>
                <option value="">All circles</option>
                {circles.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Amount (₹)">
              <Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label="Plan type">
              <Select value={form.plan_type} onChange={(e) => setForm({ ...form, plan_type: e.target.value })}>
                {["prepaid", "postpaid", "topup", "data", "combo", "dth"].map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Validity">
              <Input value={form.validity_label} onChange={(e) => setForm({ ...form, validity_label: e.target.value })} placeholder="28 days" />
            </Field>
            <Field label="Benefit label">
              <Input value={form.data_label} onChange={(e) => setForm({ ...form, data_label: e.target.value })} placeholder="2 GB/day" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description">
                <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="min-h-16" placeholder="2 GB/day · unlimited calls · 100 SMS/day" />
              </Field>
            </div>
            <Field label="Sort order">
              <Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} />
            </Field>
            <div className="flex items-end gap-5 pb-2">
              <Toggle checked={form.is_popular} onChange={(v) => setForm({ ...form, is_popular: v })} label="Popular" />
              <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active" />
              <Toggle checked={form.is_coming_soon} onChange={(v) => setForm({ ...form, is_coming_soon: v, is_active: v ? true : form.is_active })} label="Coming soon" />
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete plan?"
        description="Customers can no longer pick it. Existing orders are unaffected."
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" onClick={remove}>Delete plan</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">{deleting ? `${inr(deleting.amount_paise)} · ${deleting.validity_label}` : ""}</p>
      </Modal>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Operators                                                                  */
/* -------------------------------------------------------------------------- */
const emptyOperator: Operator = {
  code: "", category_id: "mobile", name: "", short_name: "", color: "#0F172A",
  logo_text: "", provider_code: "", robotik_lapu_id: "", zivpe_code: "", zivpe_code_low: "",
  zivpe_code_min_paise: null, zivpe_code_low_min_paise: null,
  zivpe_low_max_paise: null, is_active: true, is_coming_soon: false, sort_order: 0,
};

function OperatorsTab() {
  const { push } = useToast();
  const [rows, setRows] = useState<Operator[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState<Operator | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [balanceFor, setBalanceFor] = useState<Operator | null>(null);
  const [balanceKind, setBalanceKind] = useState<"robotik" | "zivpe" | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceData, setBalanceData] = useState<BalanceResponse["result"] | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [o, c] = await Promise.all([
      supabase.from("operators").select("*").order("sort_order"),
      supabase.from("categories").select("*").order("sort_order"),
    ]);
    setLoading(false);
    if (o.error) push({ title: "Could not load operators", description: o.error.message, tone: "error" });
    setRows((o.data ?? []) as Operator[]);
    setCategories((c.data ?? []) as Category[]);
  }, [push]);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!form) return;
    if (!form.code.trim() || !form.name.trim()) {
      push({ title: "Code and name are required", tone: "error" });
      return;
    }
    setSaving(true);
    const exists = rows.some((r) => r.code === form.code);
    const payload = {
      ...form,
      code: form.code.trim().toLowerCase(),
      provider_code: form.provider_code?.trim() || null,
      robotik_lapu_id: form.robotik_lapu_id?.trim() || null,
      zivpe_code: form.zivpe_code?.trim() || null,
      zivpe_code_low: form.zivpe_code_low?.trim() || null,
      zivpe_code_min_paise:
        form.zivpe_code_min_paise && form.zivpe_code_min_paise > 0
          ? form.zivpe_code_min_paise
          : null,
      zivpe_code_low_min_paise:
        form.zivpe_code_low_min_paise && form.zivpe_code_low_min_paise > 0
          ? form.zivpe_code_low_min_paise
          : null,
      zivpe_low_max_paise:
        form.zivpe_low_max_paise && form.zivpe_low_max_paise > 0
          ? form.zivpe_low_max_paise
          : null,
    };
    const { error } = exists
      ? await supabase.from("operators").update(payload).eq("code", payload.code)
      : await supabase.from("operators").insert(payload);
    setSaving(false);
    if (error) push({ title: "Could not save", description: error.message, tone: "error" });
    else {
      push({ title: "Operator saved" });
      setForm(null);
      load();
    }
  }

  async function checkBalance(op: Operator) {
    if (!op.provider_code) return;
    setBalanceFor(op);
    setBalanceKind("robotik");
    setBalanceLoading(true);
    setBalanceData(null);
    setBalanceError(null);
    try {
      const response = await callStaffFunction<BalanceResponse>("provider", {
        action: "balance",
        provider: "robotik",
        operator_id: op.provider_code,
      });
      setBalanceData(response.result ?? null);
    } catch (e) {
      setBalanceError(e instanceof Error ? e.message : "Could not check the balance.");
    } finally {
      setBalanceLoading(false);
    }
  }

  async function selectRechargeLapu(lapuId: string | number) {
    if (!balanceFor) return;
    const selectedId = String(lapuId).trim();
    if (!selectedId) return;
    const { error } = await supabase
      .from("operators")
      .update({ robotik_lapu_id: selectedId })
      .eq("code", balanceFor.code)
      .eq("category_id", balanceFor.category_id);
    if (error) {
      push({ title: "Could not save LAPU selection", description: error.message, tone: "error" });
      return;
    }
    setRows((current) => current.map((row) =>
      row.code === balanceFor.code && row.category_id === balanceFor.category_id
        ? { ...row, robotik_lapu_id: selectedId }
        : row,
    ));
    setBalanceFor({ ...balanceFor, robotik_lapu_id: selectedId });
    push({ title: "LAPU selected for recharge", description: `LAPU ID ${selectedId} will be sent with new Robotik recharges.` });
  }

  async function checkZivpeBalance() {
    setBalanceFor(null);
    setBalanceKind("zivpe");
    setBalanceLoading(true);
    setBalanceData(null);
    setBalanceError(null);
    try {
      const response = await callStaffFunction<BalanceResponse>("provider", {
        action: "balance",
        provider: "zivpe",
      });
      setBalanceData(response.result ?? null);
    } catch (e) {
      setBalanceError(e instanceof Error ? e.message : "Could not check the ZivPe balance.");
    } finally {
      setBalanceLoading(false);
    }
  }

  function closeBalance() {
    setBalanceKind(null);
    setBalanceFor(null);
  }

  return (
    <>
      <Card className="mb-3 flex flex-wrap items-center justify-between gap-2 p-3">
        <p className="max-w-3xl text-xs leading-relaxed text-slate-500">
          Airtel, Jio and Vi mobile prepaid recharges route through Robotik/LAPU. Airtel uses Robotik operator ID 1, Jio uses ID 16, and Vi uses ID 4. BSNL mobile and DTH recharge use ZivPe codes. A provider code does not guarantee operator plan availability. The Robotik balance check shows wallet balance only, not the status of each operator plan. DTH ZivPe codes: Airtel 8, Dish 9, Sun Direct 10, Tata Play 11, Videocon D2H 12.
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={checkZivpeBalance}>ZivPe balance</Button>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setForm({ ...emptyOperator })}>Add operator</Button>
        </div>
      </Card>
      <Card>
        {loading ? <Spinner /> : (
          <TableWrap>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Operator</th>
                  <th className="px-3 py-3 font-semibold">Category</th>
                  <th className="px-3 py-3 font-semibold">Robotik ID</th>
                  <th className="px-3 py-3 font-semibold">ZivPe code</th>
                  <th className="px-3 py-3 font-semibold">Colour</th>
                  <th className="px-3 py-3 font-semibold">Active</th>
                  <th className="px-3 py-3 font-semibold">Coming soon</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.code} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-800">{o.name}</p>
                      <p className="font-mono text-[10px] text-slate-400">{o.code}</p>
                    </td>
                    <td className="px-3 py-3 text-xs capitalize text-slate-600">{o.category_id}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-600">{o.provider_code || <span className="text-slate-300">—</span>}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-600">
                      {o.zivpe_code || o.zivpe_code_low ? (
                        <>
                          <span>{o.zivpe_code || o.zivpe_code_low}</span>
                          {o.zivpe_code_low && o.zivpe_low_max_paise ? (
                            <span className="block text-[10px] text-slate-400">
                              {o.zivpe_code_low_min_paise
                                ? `₹${(o.zivpe_code_low_min_paise / 100).toLocaleString("en-IN")}–₹${(o.zivpe_low_max_paise / 100).toLocaleString("en-IN")}`
                                : `≤ ₹${(o.zivpe_low_max_paise / 100).toLocaleString("en-IN")}`}: {o.zivpe_code_low}
                            </span>
                          ) : null}
                          {o.zivpe_code_min_paise ? (
                            <span className="block text-[10px] text-slate-400">
                              ≥ ₹{(o.zivpe_code_min_paise / 100).toLocaleString("en-IN")}: {o.zivpe_code}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3"><span className="inline-block h-4 w-4 rounded" style={{ background: o.color }} /><span className="ml-2 font-mono text-[10px] text-slate-400">{o.color}</span></td>
                    <td className="px-3 py-3"><Toggle checked={o.is_active} onChange={async () => { const { error } = await supabase.from("operators").update({ is_active: !o.is_active }).eq("code", o.code); if (error) push({ title: "Could not update", description: error.message, tone: "error" }); else load(); }} /></td>
                    <td className="px-3 py-3"><Toggle checked={o.is_coming_soon} onChange={async () => { const { error } = await supabase.from("operators").update({ is_coming_soon: !o.is_coming_soon, is_active: o.is_coming_soon ? o.is_active : true }).eq("code", o.code); if (error) push({ title: "Could not update Coming soon status", description: error.message, tone: "error" }); else load(); }} /></td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {o.provider_code ? (
                          <Button variant="outline" size="sm" onClick={() => checkBalance(o)}>Balance</Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setForm({
                              ...o,
                              provider_code: o.provider_code ?? "",
                              zivpe_code: o.zivpe_code ?? "",
                              zivpe_code_low: o.zivpe_code_low ?? "",
                              zivpe_low_max_paise: o.zivpe_low_max_paise ?? null,
                            })
                          }
                        >
                          <Pencil size={13} />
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
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form && rows.some((r) => r.code === form.code) ? `Edit ${form.name}` : "New operator"}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button loading={saving} onClick={save}>Save operator</Button></>}
      >
        {form ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code"><Input value={form.code} disabled={rows.some((r) => r.code === form.code)} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
            <Field label="Robotik operator ID" hint="Used for Airtel, Jio and Vi mobile recharge. Airtel ID 1, Jio ID 3 and Vi ID 4 are the IDs verified in production transaction history. Requires an active operator plan in the Robotik/LAPU portal.">
              <Input value={form.provider_code ?? ""} onChange={(e) => setForm({ ...form, provider_code: e.target.value })} placeholder="16" />
            </Field>
            <Field label="Robotik LAPU ID (optional)" hint="Select the LAPU used for this operator from the Balance window. Leave blank to let Robotik choose automatically.">
              <Input value={form.robotik_lapu_id ?? ""} onChange={(e) => setForm({ ...form, robotik_lapu_id: e.target.value })} placeholder="LAPU ID from Balance" />
            </Field>
            <Field label="ZivPe code" hint="provider_id from the ZivPe Operator Codes list / operators endpoint. Used for BSNL, MTNL and DTH. Airtel mobile uses Robotik.">
              <Input value={form.zivpe_code ?? ""} onChange={(e) => setForm({ ...form, zivpe_code: e.target.value })} placeholder="1" />
            </Field>
            <Field label="ZivPe low-amount code (optional)" hint="Separate ZivPe code used for a lower amount band, e.g. Airtel code 2.">
              <Input value={form.zivpe_code_low ?? ""} onChange={(e) => setForm({ ...form, zivpe_code_low: e.target.value })} placeholder="2" />
            </Field>
            <Field label="Low-amount minimum (₹)" hint="Minimum amount for the low code. Leave blank if not applicable.">
              <Input
                type="number"
                value={form.zivpe_code_low_min_paise ? form.zivpe_code_low_min_paise / 100 : ""}
                onChange={(e) => {
                  const rupees = Number(e.target.value);
                  setForm({ ...form, zivpe_code_low_min_paise: Number.isFinite(rupees) && rupees > 0 ? Math.round(rupees * 100) : null });
                }}
                placeholder="10"
              />
            </Field>
            <Field label="Low-amount maximum (₹)" hint="Maximum amount for the low code. Leave blank if not applicable.">
              <Input
                type="number"
                value={form.zivpe_low_max_paise ? form.zivpe_low_max_paise / 100 : ""}
                onChange={(e) => {
                  const rupees = Number(e.target.value);
                  setForm({
                    ...form,
                    zivpe_low_max_paise: Number.isFinite(rupees) && rupees > 0 ? Math.round(rupees * 100) : null,
                  });
                }}
                placeholder="299"
              />
            </Field>
            <Field label="Main ZivPe code minimum (₹)" hint="Minimum amount allowed for the main code. Airtel code 1 starts at ₹349.">
              <Input
                type="number"
                value={form.zivpe_code_min_paise ? form.zivpe_code_min_paise / 100 : ""}
                onChange={(e) => {
                  const rupees = Number(e.target.value);
                  setForm({ ...form, zivpe_code_min_paise: Number.isFinite(rupees) && rupees > 0 ? Math.round(rupees * 100) : null });
                }}
                placeholder="349"
              />
            </Field>
            <Field label="Category">
              <Select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                {categories.filter((c) => c.kind === "plan").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Short name"><Input value={form.short_name} onChange={(e) => setForm({ ...form, short_name: e.target.value })} /></Field>
            <Field label="Logo text"><Input value={form.logo_text} onChange={(e) => setForm({ ...form, logo_text: e.target.value })} /></Field>
            <Field label="Colour"><Input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="p-1" /></Field>
            <Field label="Sort order"><Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} /></Field>
            <div className="flex flex-wrap items-end gap-5 pb-2">
              <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active" />
              <Toggle checked={form.is_coming_soon} onChange={(v) => setForm({ ...form, is_coming_soon: v, is_active: v ? true : form.is_active })} label="Coming soon" />
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(balanceKind)}
        onClose={closeBalance}
        title={
          balanceKind === "zivpe"
            ? "ZivPe wallet balance"
            : balanceFor
            ? `LAPU balance · ${balanceFor.name}`
            : "LAPU balance"
        }
        description={
          balanceKind === "zivpe"
            ? "Shared ZivPe wallet for services not routed through Robotik, including DTH and bill payments"
            : balanceFor?.provider_code
            ? `Robotik operator ID ${balanceFor.provider_code} · Airtel, Jio and Vi mobile recharge · wallet balance only, not operator plan status`
            : ""
        }
        footer={<Button variant="outline" onClick={closeBalance}>Close</Button>}
      >
        {balanceLoading ? (
          <Spinner label={balanceKind === "zivpe" ? "Checking ZivPe…" : "Checking Robotik…"} />
        ) : balanceError ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs leading-relaxed text-rose-700">{balanceError}</div>
        ) : balanceData ? (
          balanceKind === "zivpe" ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Wallet balance</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">
                  {typeof balanceData.wallet_balance === "number"
                    ? `₹${balanceData.wallet_balance.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                    : "—"}
                </p>
              </div>
              {balanceData.message ? <p className="text-xs text-slate-500">{balanceData.message}</p> : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-100 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Status</p>
                  <p className="mt-0.5 text-xs font-semibold capitalize text-slate-800">{balanceData.status}</p>
                </div>
                <div className="rounded-lg border border-slate-100 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Operator</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">{balanceData.operator || "—"}</p>
                </div>
                <div className="rounded-lg border border-slate-100 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">LAPUs</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">{balanceData.lapu_count ?? balanceData.balances?.length ?? 0}</p>
                </div>
              </div>
              {balanceData.message ? <p className="text-xs text-slate-500">{balanceData.message}</p> : null}
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-left text-[10px] uppercase tracking-wide text-slate-400">
                      <th className="px-3 py-2 font-semibold">LAPU</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 text-right font-semibold">Balance</th>
                      <th className="px-3 py-2 text-right font-semibold">Recharge LAPU</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(balanceData.balances ?? []).map((b, idx) => (
                      <tr key={`${b.lapu_id ?? idx}`} className="border-b border-slate-50 last:border-0">
                        <td className="px-3 py-2">
                          <p className="font-medium text-slate-700">{b.lapu_no || b.lapu_id || "—"}</p>
                          {b.lapu_id && b.lapu_no ? <p className="font-mono text-[10px] text-slate-400">ID {b.lapu_id}</p> : null}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{b.error || b.status || "—"}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {typeof b.balance === "number" ? `₹${b.balance.toLocaleString("en-IN")}` : "—"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            size="sm"
                            variant={balanceFor?.robotik_lapu_id === String(b.lapu_id) ? "primary" : "outline"}
                            disabled={b.lapu_id == null}
                            onClick={() => b.lapu_id != null && selectRechargeLapu(b.lapu_id)}
                          >
                            {balanceFor?.robotik_lapu_id === String(b.lapu_id) ? "Selected" : "Use for recharge"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : (
          <p className="text-sm text-slate-500">No balance was returned.</p>
        )}
      </Modal>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Circles                                                                    */
/* -------------------------------------------------------------------------- */
function CirclesTab() {
  const { push } = useToast();
  const [rows, setRows] = useState<Circle[]>([]);
  const [form, setForm] = useState<Circle | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("circles").select("*").order("sort_order");
    setLoading(false);
    if (error) push({ title: "Could not load circles", description: error.message, tone: "error" });
    setRows((data ?? []) as Circle[]);
  }, [push]);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!form) return;
    setSaving(true);
    const exists = rows.some((r) => r.code === form.code);
    const { error } = exists
      ? await supabase.from("circles").update(form).eq("code", form.code)
      : await supabase.from("circles").insert(form);
    setSaving(false);
    if (error) push({ title: "Could not save", description: error.message, tone: "error" });
    else { push({ title: "Circle saved" }); setForm(null); load(); }
  }

  return (
    <>
      <Card className="mb-3 flex items-center justify-between p-3">
        <p className="text-xs text-slate-500">Telecom circles used for mobile prepaid plans.</p>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => setForm({ code: "", name: "", is_active: true, is_coming_soon: false, sort_order: rows.length * 10 + 10 })}>Add circle</Button>
      </Card>
      <Card>
        {loading ? <Spinner /> : (
          <TableWrap>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Name</th>
                  <th className="px-3 py-3 font-semibold">Code</th>
                  <th className="px-3 py-3 font-semibold">Active</th>
                  <th className="px-3 py-3 font-semibold">Coming soon</th>
                  <th className="px-5 py-3 text-right font-semibold">Edit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.code} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3 text-xs font-semibold text-slate-800">{c.name}</td>
                    <td className="px-3 py-3 font-mono text-[10px] text-slate-500">{c.code}</td>
                    <td className="px-3 py-3"><Toggle checked={c.is_active} onChange={async () => { const { error } = await supabase.from("circles").update({ is_active: !c.is_active }).eq("code", c.code); if (error) push({ title: "Could not update", description: error.message, tone: "error" }); else load(); }} /></td>
                    <td className="px-3 py-3"><Toggle checked={c.is_coming_soon} onChange={async () => { const { error } = await supabase.from("circles").update({ is_coming_soon: !c.is_coming_soon, is_active: c.is_coming_soon ? c.is_active : true }).eq("code", c.code); if (error) push({ title: "Could not update Coming soon status", description: error.message, tone: "error" }); else load(); }} /></td>
                    <td className="px-5 py-3 text-right"><Button variant="ghost" size="sm" onClick={() => setForm({ ...c })}><Pencil size={13} /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form && rows.some((r) => r.code === form.code) ? `Edit ${form.name}` : "New circle"}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button loading={saving} onClick={save}>Save</Button></>}
      >
        {form ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Code" hint="lowercase slug"><Input value={form.code} disabled={rows.some((r) => r.code === form.code)} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase().replace(/\s+/g, "_") })} /></Field>
            <Field label="Sort order"><Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} /></Field>
            <div className="flex flex-wrap items-end gap-5 pb-2">
              <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active" />
              <Toggle checked={form.is_coming_soon} onChange={(v) => setForm({ ...form, is_coming_soon: v, is_active: v ? true : form.is_active })} label="Coming soon" />
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
