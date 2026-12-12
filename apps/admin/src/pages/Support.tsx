import { useCallback, useEffect, useRef, useState } from "react";
import { Headphones, MessageSquare, Search, Send, ShieldCheck, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { dateTime, timeAgo, titleCase } from "../lib/format";
import type { SupportMessage, SupportTicket } from "../lib/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Spinner,
  Tabs,
  Textarea,
} from "../components/ui";

const TABS = [
  { id: "open", label: "Open" },
  { id: "pending", label: "Pending" },
  { id: "resolved", label: "Resolved" },
  { id: "all", label: "All" },
] as const;

type TicketRow = SupportTicket & { profiles?: { phone: string; full_name: string } };

export function SupportPage() {
  const { staff } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("open");
  const [rows, setRows] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TicketRow | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from("support_tickets")
      .select("*,profiles(phone,full_name)");
    if (tab !== "all") query = query.eq("status", tab);
    const term = search.trim().replaceAll(/[,()]/g, " ").trim();
    if (term) {
      const parts = [`subject.ilike.%${term}%`, `profiles.phone.ilike.%${term}%`, `profiles.full_name.ilike.%${term}%`];
      if (/^\d+$/.test(term)) parts.push(`ticket_no.eq.${term}`);
      query = query.or(parts.join(","));
    }
    const { data, error: err } = await query
      .order("last_message_at", { ascending: false })
      .limit(100);
    setLoading(false);
    if (err) setError(err.message);
    else {
      setError(null);
      setRows((data ?? []) as TicketRow[]);
    }
  }, [tab, search]);

  useEffect(() => {
    const t = window.setTimeout(load, 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const loadMessages = useCallback(async (ticketId: string) => {
    setMessagesLoading(true);
    const { data, error: err } = await supabase
      .from("support_messages")
      .select("*")
      .eq("ticket_id", ticketId)
      .order("created_at");
    setMessagesLoading(false);
    if (err) push({ title: "Could not load messages", description: err.message, tone: "error" });
    setMessages((data ?? []) as SupportMessage[]);
  }, [push]);

  useEffect(() => {
    if (selected) loadMessages(selected.id);
  }, [selected, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendReply() {
    if (!selected || !reply.trim() || !staff) return;
    setSending(true);
    const { error: err } = await supabase.from("support_messages").insert({
      ticket_id: selected.id,
      sender: "staff",
      sender_id: staff.user_id,
      body: reply.trim(),
    });
    if (err) {
      setSending(false);
      push({ title: "Could not send reply", description: err.message, tone: "error" });
      return;
    }
    const nextStatus = selected.status === "open" ? "pending" : selected.status;
    await supabase
      .from("support_tickets")
      .update({ status: nextStatus, last_message_at: new Date().toISOString() })
      .eq("id", selected.id);
    setSending(false);
    setReply("");
    setSelected({ ...selected, status: nextStatus as SupportTicket["status"] });
    loadMessages(selected.id);
    load();
  }

  async function setStatus(status: SupportTicket["status"]) {
    if (!selected) return;
    const { error: err } = await supabase
      .from("support_tickets")
      .update({ status })
      .eq("id", selected.id);
    if (err) {
      push({ title: "Could not update ticket", description: err.message, tone: "error" });
      return;
    }
    push({ title: `Ticket marked ${status}` });
    setSelected({ ...selected, status });
    load();
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Customer care"
        title="Support inbox"
        subtitle="Every in-app message and WhatsApp enquiry in one thread. Replies reach the customer's notifications."
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticket, phone or subject…"
              className="pl-9"
            />
          </div>
          <Tabs tabs={TABS.map((t) => ({ id: t.id, label: t.label }))} active={tab} onChange={setTab} />
        </div>
      </Card>

      {error ? <Card className="mb-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</Card> : null}

      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <Card className="overflow-hidden">
          {loading ? (
            <Spinner label="Loading tickets…" />
          ) : rows.length === 0 ? (
            <EmptyState icon={<Headphones size={20} />} title="No tickets here" description="New customer messages arrive in Open." />
          ) : (
            <div className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
              {rows.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelected(t)}
                  className={`block w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                    selected?.id === t.id ? "bg-emerald-50/60" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-slate-800">
                      #{t.ticket_no} · {t.subject}
                    </p>
                    <Badge status={t.status} />
                  </div>
                  <p className="mt-1 truncate text-[11px] text-slate-500">
                    {t.profiles?.full_name || "Customer"} · {t.profiles?.phone}
                  </p>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{titleCase(t.category)}</span>
                    <span>{timeAgo(t.last_message_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card className="flex min-h-[460px] flex-col">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                icon={<MessageSquare size={20} />}
                title="Pick a conversation"
                description="Messages, customer details and reply box appear here."
              />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    #{selected.ticket_no} · {selected.subject}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {selected.profiles?.full_name || "Customer"} · {selected.profiles?.phone} · opened{" "}
                    {dateTime(selected.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge status={selected.status} />
                  <Select
                    value={selected.status}
                    onChange={(e) => setStatus(e.target.value as SupportTicket["status"])}
                    className="h-8 w-auto text-xs"
                  >
                    <option value="open">Open</option>
                    <option value="pending">Pending</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </Select>
                  <Button variant="ghost" size="sm" onClick={() => setSelected(null)} aria-label="Close conversation">
                    <X size={15} />
                  </Button>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                {messagesLoading ? (
                  <Spinner label="Loading conversation…" />
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-400">No messages yet.</p>
                ) : (
                  messages.map((m) => {
                    const mine = m.sender === "staff";
                    return (
                      <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                            mine
                              ? "rounded-br-sm bg-emerald-600 text-white"
                              : "rounded-bl-sm bg-slate-100 text-slate-800"
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{m.body}</p>
                          <p className={`mt-1 text-[10px] ${mine ? "text-emerald-100" : "text-slate-400"}`}>
                            {m.sender === "system" ? "System" : mine ? "You" : "Customer"} · {dateTime(m.created_at)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <div className="border-t border-slate-100 p-4">
                <Textarea
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Type a reply to the customer…"
                  className="min-h-20"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) sendReply();
                  }}
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1 text-[10px] text-slate-400">
                    <ShieldCheck size={12} /> Shown to the customer in their support thread
                  </p>
                  <Button size="sm" loading={sending} disabled={!reply.trim()} onClick={sendReply} icon={<Send size={14} />}>
                    Send reply
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
