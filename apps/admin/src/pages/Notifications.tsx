import { useCallback, useEffect, useState } from "react";
import { Bell, Send, Users } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { dateTime, timeAgo } from "../lib/format";
import { Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Spinner, Textarea, Toggle } from "../components/ui";

type Row = {
  id: string;
  user_id: string | null;
  audience: "user" | "all";
  title: string;
  body: string;
  action_type: string;
  action_value: string | null;
  read_at: string | null;
  created_at: string;
  profiles?: { phone: string; full_name: string } | null;
};

type Recipient = { phone: string; full_name: string } | null;

export function NotificationsPage() {
  const { push } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [broadcast, setBroadcast] = useState(true);
  const [phone, setPhone] = useState("");
  const [recipient, setRecipient] = useState<Recipient>(null);
  const [lookup, setLookup] = useState<"idle" | "searching" | "missing">("idle");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [actionType, setActionType] = useState("none");
  const [actionValue, setActionValue] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from("notifications")
      .select("*,profiles(phone,full_name)")
      .order("created_at", { ascending: false })
      .limit(60);
    setLoading(false);
    if (err) setError(err.message);
    else {
      setError(null);
      setRows((data ?? []) as Row[]);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function findRecipient() {
    const clean = phone.replace(/\D/g, "");
    if (clean.length < 10) return;
    setLookup("searching");
    const { data } = await supabase
      .from("profiles")
      .select("phone,full_name")
      .eq("phone", `+91${clean.slice(-10)}`)
      .maybeSingle();
    setRecipient(data as Recipient);
    setLookup(data ? "idle" : "missing");
  }

  async function send() {
    if (!title.trim() || !body.trim()) {
      push({ title: "Add a title and message", tone: "error" });
      return;
    }
    if (!broadcast && !recipient) {
      push({ title: "Find a customer first", description: "Enter the mobile number and press Look up.", tone: "error" });
      return;
    }
    setSending(true);
    const { data: profile } = broadcast
      ? { data: null }
      : await supabase.from("profiles").select("id").eq("phone", recipient!.phone).maybeSingle();


    const { error: err } = await supabase.from("notifications").insert({
      user_id: broadcast ? null : profile?.id ?? null,
      audience: broadcast ? "all" : "user",
      title: title.trim(),
      body: body.trim(),
      action_type: actionType,
      action_value: actionType === "none" ? null : actionValue.trim() || null,
    });
    setSending(false);
    if (err) {
      push({ title: "Could not send notification", description: err.message, tone: "error" });
      return;
    }
    push({
      title: broadcast ? "Notification sent to everyone" : `Notification sent to ${recipient?.phone}`,
      description: "It appears in the app's notification screen.",
    });
    setTitle("");
    setBody("");
    setActionType("none");
    setActionValue("");
    load();
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Engagement"
        title="Notifications"
        subtitle="Send an in-app message to one customer or every customer. Use it for payment updates, offers and maintenance notices."
      />

      <div className="grid gap-5 xl:grid-cols-[420px_1fr]">
        <Card>
          <CardHeader title="Compose" subtitle="Delivered to the app instantly" />
          <div className="space-y-4 p-5">
            <Toggle checked={broadcast} onChange={setBroadcast} label="Send to all customers" />

            {!broadcast ? (
              <Field label="Customer mobile" hint="10-digit India mobile number">
                <div className="flex gap-2">
                  <Input
                    value={phone}
                    onChange={(e) => { setPhone(e.target.value); setRecipient(null); setLookup("idle"); }}
                    onKeyDown={(e) => e.key === "Enter" && findRecipient()}
                    placeholder="9876543210"
                    inputMode="numeric"
                  />
                  <Button variant="outline" onClick={findRecipient} loading={lookup === "searching"} disabled={phone.replace(/\D/g, "").length < 10}>
                    Look up
                  </Button>
                </div>
              </Field>
            ) : null}

            {!broadcast && recipient ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <p className="font-semibold">{recipient.full_name || "Customer"}</p>
                <p>{recipient.phone}</p>
              </div>
            ) : null}
            {!broadcast && lookup === "missing" ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                No customer with that number. They need to sign in to the app first.
              </div>
            ) : null}

            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Your recharge was successful" maxLength={90} />
            </Field>
            <Field label="Message">
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a short, useful message…" maxLength={400} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Opens">
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="none">Nothing</option>
                  <option value="wallet">Wallet</option>
                  <option value="orders">Order history</option>
                  <option value="support">Support</option>
                  <option value="url">A link</option>
                </select>
              </Field>
              {actionType === "url" ? (
                <Field label="URL">
                  <Input value={actionValue} onChange={(e) => setActionValue(e.target.value)} placeholder="https://…" />
                </Field>
              ) : null}
            </div>

            <Button className="w-full" loading={sending} onClick={send} icon={broadcast ? <Users size={15} /> : <Send size={15} />}>
              {broadcast ? "Send to all customers" : "Send notification"}
            </Button>
            <p className="text-[10px] leading-relaxed text-slate-400">
              Notifications are stored per customer. Broadcasts are kept as a single row with audience “all” and are visible to everyone in the app.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent notifications"
            subtitle="Newest 60 messages"
            action={<Bell size={16} className="text-slate-400" />}
          />
          {error ? <div className="border-b border-rose-100 bg-rose-50 px-5 py-3 text-xs text-rose-700">{error}</div> : null}
          {loading ? (
            <Spinner label="Loading notifications…" />
          ) : rows.length === 0 ? (
            <EmptyState icon={<Bell size={20} />} title="Nothing sent yet" description="Your first notification will appear here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {rows.map((n) => (
                <div key={n.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs font-bold text-slate-800">{n.title}</p>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      n.audience === "all" ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-600"
                    }`}>
                      {n.audience === "all" ? "Everyone" : n.profiles?.phone ?? "Customer"}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{n.body}</p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {timeAgo(n.created_at)} · {n.action_type === "none" ? "no action" : n.action_type}
                    {n.read_at ? " · read" : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="mt-4 text-[11px] text-slate-400">Times shown are device local · {dateTime(new Date().toISOString())}</p>
    </div>
  );
}
