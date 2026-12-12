import { useCallback, useEffect, useState } from "react";
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserCog } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { dateOnly } from "../lib/format";
import type { Staff, StaffRole } from "../lib/types";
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
  Toggle,
} from "../components/ui";

type Form = {
  user_id: string;
  email: string;
  full_name: string;
  role: StaffRole;
  is_active: boolean;
};

const emptyForm: Form = { user_id: "", email: "", full_name: "", role: "support", is_active: true };

const ROLE_HELP: Record<StaffRole, string> = {
  admin: "Everything, including settings, staff and money controls.",
  ops: "Catalogue, orders, top-ups, coupons and customers. No settings or staff.",
  support: "Read orders and customers, reply to support tickets and send notifications.",
};

export function StaffPage() {
  const { staff: me } = useAuth();
  const { push } = useToast();
  const [rows, setRows] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<Staff | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Staff | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("staff").select("*").order("created_at");
    setLoading(false);
    if (error) push({ title: "Could not load staff", description: error.message, tone: "error" });
    setRows((data ?? []) as Staff[]);
  }, [push]);

  useEffect(() => { load(); }, [load]);

  function startCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
  }

  function startEdit(s: Staff) {
    setEditing(s);
    setForm({ user_id: s.user_id, email: s.email, full_name: s.full_name, role: s.role, is_active: s.is_active });
  }

  async function save() {
    if (!form) return;
    if (!editing && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(form.user_id.trim())) {
      push({ title: "Enter a valid auth user id", description: "Copy the UUID from Supabase → Authentication → Users.", tone: "error" });
      return;
    }
    if (!form.email.trim()) {
      push({ title: "Email is required", tone: "error" });
      return;
    }
    setSaving(true);
    const payload = {
      email: form.email.trim().toLowerCase(),
      full_name: form.full_name.trim(),
      role: form.role,
      is_active: form.is_active,
      updated_at: new Date().toISOString(),
    };
    const { error } = editing
      ? await supabase.from("staff").update(payload).eq("user_id", editing.user_id)
      : await supabase.from("staff").insert({ ...payload, user_id: form.user_id.trim() });
    setSaving(false);
    if (error) {
      push({ title: "Could not save staff member", description: error.message, tone: "error" });
      return;
    }
    push({ title: editing ? "Staff member updated" : "Staff member added" });
    setForm(null);
    setEditing(null);
    load();
  }

  async function remove() {
    if (!deleting) return;
    if (deleting.user_id === me?.user_id) {
      push({ title: "You cannot remove your own access", tone: "error" });
      return;
    }
    const { error } = await supabase.from("staff").delete().eq("user_id", deleting.user_id);
    if (error) push({ title: "Could not remove staff member", description: error.message, tone: "error" });
    else {
      push({ title: "Staff access removed" });
      setDeleting(null);
      load();
    }
  }

  async function toggle(s: Staff) {
    if (s.user_id === me?.user_id) {
      push({ title: "Ask another admin to change your own access", tone: "error" });
      return;
    }
    const { error } = await supabase.from("staff").update({ is_active: !s.is_active }).eq("user_id", s.user_id);
    if (error) push({ title: "Could not update", description: error.message, tone: "error" });
    else {
      push({ title: s.is_active ? "Access paused" : "Access restored" });
      load();
    }
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Access control"
        title="Staff & roles"
        subtitle="Only staff listed here can sign in to this console. Customers use the mobile app and never see it."
        action={<Button size="sm" icon={<Plus size={14} />} onClick={startCreate}>Add staff</Button>}
      />

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 text-[11px] leading-relaxed text-sky-900">
        <KeyRound size={15} className="mt-0.5 shrink-0" />
        <p>
          Staff sign-in accounts live in <strong>Supabase Auth</strong>. Create the user there first
          (Authentication → Users → Add user, with a password), then paste their user id here. Passwords are handled
          only by Supabase.
        </p>
      </div>

      <Card>
        {loading ? (
          <Spinner label="Loading staff…" />
        ) : rows.length === 0 ? (
          <EmptyState icon={<UserCog size={20} />} title="No staff yet" description="Add the first admin using the user id from Supabase Auth." />
        ) : (
          <TableWrap>
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-3 font-semibold">Staff member</th>
                  <th className="px-3 py-3 font-semibold">Role</th>
                  <th className="px-3 py-3 font-semibold">Access</th>
                  <th className="px-3 py-3 font-semibold">Added</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.user_id} className="border-b border-slate-50 last:border-0">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-800">
                        {s.full_name || "Staff member"}
                        {s.user_id === me?.user_id ? <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500">you</span> : null}
                      </p>
                      <p className="text-[11px] text-slate-500">{s.email}</p>
                      <p className="font-mono text-[9px] text-slate-400">{s.user_id}</p>
                    </td>
                    <td className="px-3 py-3">
                      <Badge status={s.role === "admin" ? "active" : "open"} className="capitalize" />
                      <p className="mt-1 max-w-[230px] text-[10px] leading-relaxed text-slate-400">{ROLE_HELP[s.role]}</p>
                    </td>
                    <td className="px-3 py-3"><Toggle checked={s.is_active} onChange={() => toggle(s)} label={s.is_active ? "Active" : "Paused"} /></td>
                    <td className="px-3 py-3 text-[11px] text-slate-500">{dateOnly(s.created_at)}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(s)}><Pencil size={13} /></Button>
                        <Button variant="ghost" size="sm" className="text-rose-600 hover:bg-rose-50" disabled={s.user_id === me?.user_id} onClick={() => setDeleting(s)}>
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

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {(["admin", "ops", "support"] as StaffRole[]).map((role) => (
          <Card key={role} className="p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-emerald-600" />
              <p className="text-xs font-bold capitalize text-slate-800">{role}</p>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{ROLE_HELP[role]}</p>
          </Card>
        ))}
      </div>

      <Modal
        open={Boolean(form)}
        onClose={() => { setForm(null); setEditing(null); }}
        title={editing ? `Edit ${editing.full_name || editing.email}` : "Add staff member"}
        description={editing ? "Role and access changes apply on their next request." : "The auth user must already exist in Supabase."}
        footer={
          <>
            <Button variant="outline" onClick={() => { setForm(null); setEditing(null); }}>Cancel</Button>
            <Button loading={saving} onClick={save}>{editing ? "Save changes" : "Add staff"}</Button>
          </>
        }
      >
        {form ? (
          <div className="space-y-4">
            <Field label="Auth user id" hint="Authentication → Users → copy the user id">
              <Input
                value={form.user_id}
                disabled={Boolean(editing)}
                onChange={(e) => setForm({ ...form, user_id: e.target.value })}
                placeholder="00000000-0000-0000-0000-000000000000"
                className="font-mono text-xs"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email">
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.com" />
              </Field>
              <Field label="Full name">
                <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Priya Sharma" />
              </Field>
            </div>
            <Field label="Role">
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}>
                <option value="admin">Admin — full control</option>
                <option value="ops">Ops — catalogue & money</option>
                <option value="support">Support — tickets only</option>
              </Select>
            </Field>
            <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active (can sign in)" />
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Remove staff access?"
        description="They keep their Supabase Auth account but can no longer open the console. Re-add them any time."
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" onClick={remove}>Remove access</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">{deleting?.full_name || deleting?.email}</p>
      </Modal>
    </div>
  );
}
