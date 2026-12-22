import { admin, audit } from "../_shared/db.ts";
import { ZivPeProvider } from "../_shared/zivpe.ts";
import { recordOutcome } from "../_shared/settlement.ts";

type OrderRow = {
  id: string;
  order_no: number | string;
  status: string;
  provider: string;
  provider_ref: string | null;
  provider_submitted_at: string | null;
};

/**
 * ZivPe callback / webhook.
 *
 * ZivPe calls:
 *   {CALLBACK_URL}?order_id=...&request_order_id=...&status=...&number=...&amount=...
 *
 * The query is treated only as a hint. The order is looked up by our own
 * order number (request_order_id / api_order_id) and the final state is
 * confirmed with ZivPe check_status before any money is settled. The handler is
 * idempotent and always answers HTTP 200 so ZivPe does not retry forever.
 */
Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    const params = url.searchParams;
    let requestOrderId = (params.get("request_order_id") ?? "").trim();
    let callbackOrderId = (params.get("order_id") ?? "").trim();
    let callbackStatus = (params.get("status") ?? "").trim().toLowerCase();

    if (req.method === "POST") {
      try {
        const body = await req.json() as Record<string, unknown>;
        if (!requestOrderId && body.request_order_id) requestOrderId = String(body.request_order_id).trim();
        if (!callbackOrderId && body.order_id) callbackOrderId = String(body.order_id).trim();
        if (!callbackStatus && body.status) callbackStatus = String(body.status).trim().toLowerCase();
      } catch {
        // query parameters are enough
      }
    }

    if (!/^\d{1,18}$/.test(requestOrderId)) {
      return new Response("OK", { status: 200 });
    }

    const { data, error } = await admin
      .from("orders")
      .select("id,order_no,status,provider,provider_ref,provider_submitted_at")
      .eq("order_no", requestOrderId)
      .maybeSingle();
    if (error) {
      console.error("callback order lookup failed", error.code, error.message);
      return new Response("OK", { status: 200 });
    }
    if (!data) return new Response("OK", { status: 200 });

    const order = data as OrderRow;
    if (order.status !== "processing" || order.provider !== "zivpe" || !order.provider_submitted_at) {
      return new Response("OK", { status: 200 });
    }
    // When we already stored ZivPe's order_id, require the callback to quote
    // it. Anyone can guess our sequential order numbers, so this stops
    // arbitrary requests from triggering check_status calls.
    if (order.provider_ref && (!callbackOrderId || callbackOrderId !== order.provider_ref)) {
      console.error("callback ignored: order_id does not match the stored ZivPe order");
      return new Response("OK", { status: 200 });
    }

    const adapter = new ZivPeProvider();
    if (!adapter.isConfigured()) {
      console.error("callback skipped: ZIVPE_API_TOKEN is not configured");
      return new Response("OK", { status: 200 });
    }

    // Confirm with ZivPe instead of trusting unauthenticated callback fields.
    const outcome = await adapter.checkStatus(String(order.order_no));
    if (outcome.status === "pending") {
      return new Response("OK", { status: 200 });
    }

    const recorded = await recordOutcome(order.id, String(order.order_no), outcome, "zivpe");
    try {
      await audit({
        action: "order.provider_callback",
        entity: "order",
        entity_id: order.id,
        details: {
          order_no: Number(order.order_no) || order.order_no,
          provider: "zivpe",
          callback_order_id: callbackOrderId || null,
          callback_status: callbackStatus || null,
          refunded: outcome.status === "failed",
          recorded: recorded?.status ?? null,
          provider_ref: outcome.providerRef ?? order.provider_ref ?? null,
        },
      });
    } catch {
      // audit is best effort; settlement already happened
    }

    return new Response("OK", { status: 200 });
  } catch (err) {
    console.error("provider-callback error", err instanceof Error ? err.message : String(err));
    return new Response("OK", { status: 200 });
  }
});
