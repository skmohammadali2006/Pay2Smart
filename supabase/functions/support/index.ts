import { ApiError, json, preflight, readJson, requiredString } from "../_shared/http.ts";
import { admin } from "../_shared/db.ts";
import { requireCustomer, errorResponse } from "../_shared/auth.ts";

type Body = {
  action?: "create" | "reply" | "close" | "list";
  ticket_id?: string;
  subject?: string;
  category?: string;
  message?: string;
};

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  try {
    const customer = await requireCustomer(req);
    const body = await readJson<Body>(req);

    if (body.action === "create") {
      const subject = requiredString(body.subject, "subject", 3, 100);
      const message = requiredString(body.message, "message", 3, 2000);
      const category = requiredString(body.category ?? "general", "category", 2, 30);

      const { data: ticket, error } = await admin
        .from("support_tickets")
        .insert({ user_id: customer.id, subject, category, source: "app" })
        .select("id,ticket_no,subject,category,status,created_at")
        .single();
      if (error) throw new Error(error.message);

      const { error: messageError } = await admin.from("support_messages").insert({
        ticket_id: ticket.id,
        sender: "user",
        sender_id: customer.id,
        body: message,
      });
      if (messageError) throw new Error(messageError.message);

      await admin.from("support_tickets").update({
        last_message_at: new Date().toISOString(),
      }).eq("id", ticket.id);

      return json({ ok: true, ticket, message: "We received your message. Our team will reply shortly." });
    }

    if (body.action === "reply") {
      const ticketId = requiredString(body.ticket_id, "ticket_id");
      const message = requiredString(body.message, "message", 1, 2000);
      const { data: ticket } = await admin
        .from("support_tickets")
        .select("id,status")
        .eq("id", ticketId)
        .eq("user_id", customer.id)
        .maybeSingle();
      if (!ticket) throw new ApiError("Ticket not found.", 404, "TICKET_NOT_FOUND");
      if (ticket.status === "closed") throw new ApiError("This ticket is closed.", 409, "TICKET_CLOSED");

      const { error } = await admin.from("support_messages").insert({
        ticket_id: ticketId,
        sender: "user",
        sender_id: customer.id,
        body: message,
      });
      if (error) throw new Error(error.message);
      await admin.from("support_tickets").update({
        last_message_at: new Date().toISOString(),
        status: "open",
      }).eq("id", ticketId);
      return json({ ok: true });
    }

    if (body.action === "close") {
      const ticketId = requiredString(body.ticket_id, "ticket_id");
      const { data } = await admin
        .from("support_tickets")
        .select("id")
        .eq("id", ticketId)
        .eq("user_id", customer.id)
        .maybeSingle();
      if (!data) throw new ApiError("Ticket not found.", 404, "TICKET_NOT_FOUND");
      await admin.from("support_tickets").update({ status: "closed" }).eq("id", ticketId);
      return json({ ok: true });
    }

    if (body.action === "list") {
      const { data: tickets } = await admin
        .from("support_tickets")
        .select("id,ticket_no,subject,category,status,priority,last_message_at,created_at")
        .eq("user_id", customer.id)
        .order("last_message_at", { ascending: false })
        .limit(20);
      return json({ ok: true, tickets: tickets ?? [] });
    }

    throw new ApiError("Unknown action.", 400, "UNKNOWN_ACTION");
  } catch (err) {
    return errorResponse(err);
  }
});
