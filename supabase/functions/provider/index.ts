import { ApiError, json, preflight, readJson, requiredString } from "../_shared/http.ts";
import { admin, audit } from "../_shared/db.ts";
import { requireStaff, errorResponse } from "../_shared/auth.ts";
import { RobotikProvider } from "../_shared/robotik.ts";
import { ZivPeProvider } from "../_shared/zivpe.ts";
import { getProviderForOrder } from "../_shared/provider.ts";
import { syncProviderOrder, type ProviderOrderRow } from "../_shared/settlement.ts";

type Body = {
  action?: "requery" | "balance";
  order_id?: string;
  operator_id?: string | number;
  lapu_id?: string | number | null;
  provider?: string;
};

type AdminOrderRow = {
  id: string;
  order_no: number | string;
  status: string;
  provider: string;
  provider_order_id: string | null;
  provider_submitted_at: string | null;
  provider_checked_at: string | null;
  provider_next_check_at: string | null;
};

const ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

function optionalId(value: unknown, name: string): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = String(value).trim();
  if (!text) return undefined;
  if (!ID_PATTERN.test(text)) {
    throw new ApiError(`${name} is not a valid Robotik id.`, 400, "VALIDATION");
  }
  return text;
}

async function loadAdminOrder(orderId: string) {
  const { data, error } = await admin
    .from("admin_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();
  if (error) {
    console.error("admin order lookup failed", error.code, error.message);
    throw new ApiError("Could not load that order.", 500, "ORDER_LOAD_FAILED");
  }
  if (!data) throw new ApiError("Order not found.", 404, "ORDER_NOT_FOUND");
  return data as Record<string, unknown>;
}

function retryAfterSeconds(row: AdminOrderRow): number {
  const window = row.provider === "zivpe" ? 30_000 : 90_000;
  const next = row.provider_next_check_at ? Date.parse(row.provider_next_check_at) : NaN;
  const checked = row.provider_checked_at ? Date.parse(row.provider_checked_at) : NaN;
  const target = Number.isFinite(next)
    ? next
    : (Number.isFinite(checked) ? checked + window : Date.now() + window);
  return Math.max(1, Math.ceil((target - Date.now()) / 1000));
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  try {
    const actor = await requireStaff(req, ["admin", "ops"]);
    const body = await readJson<Body>(req);

    if (body.action === "requery") {
      const orderId = requiredString(body.order_id, "order_id", 8, 64);
      const { data: row, error } = await admin
        .from("orders")
        .select(
          "id,order_no,status,provider,provider_order_id,provider_submitted_at,provider_checked_at,provider_next_check_at",
        )
        .eq("id", orderId)
        .maybeSingle();
      if (error) {
        console.error("order lookup failed", error.code, error.message);
        throw new ApiError("Could not load that order.", 500, "ORDER_LOAD_FAILED");
      }
      if (!row) throw new ApiError("Order not found.", 404, "ORDER_NOT_FOUND");

      const order = row as AdminOrderRow;
      if (order.status !== "processing") {
        return json({ ok: true, checked: false, already_final: true, order: await loadAdminOrder(orderId) });
      }
      if (!getProviderForOrder(order.provider)?.checkStatus) {
        throw new ApiError("Only Robotik and ZivPe orders can be requeried at the provider.", 422, "NOT_PROVIDER_ORDER");
      }
      if (!order.provider_submitted_at) {
        throw new ApiError(
          "This order was never submitted to the provider. It can be refunded instead.",
          409,
          "ORDER_NOT_SUBMITTED",
        );
      }

      const checked = await syncProviderOrder(order as ProviderOrderRow);
      const fresh = {
        ...order,
      };
      const { data: updatedRow } = await admin
        .from("orders")
        .select("id,order_no,status,provider,provider_order_id,provider_submitted_at,provider_checked_at,provider_next_check_at")
        .eq("id", orderId)
        .maybeSingle();
      if (updatedRow) Object.assign(fresh, updatedRow);
      const settled = fresh.status !== "processing";
      const wait = settled ? 0 : retryAfterSeconds(fresh);

      try {
        await audit({
          actor_id: actor.user_id,
          actor_email: actor.email,
          action: "order.admin_requery",
          entity: "order",
          entity_id: orderId,
          details: {
            order_no: Number(order.order_no) || order.order_no,
            provider: order.provider,
            checked,
            status: fresh.status,
            retry_after_seconds: wait || null,
          },
        });
      } catch {
        // audit is best-effort for staff actions too
      }

      return json({
        ok: true,
        checked,
        throttled: !checked,
        retry_after_seconds: wait,
        order: await loadAdminOrder(orderId),
      });
    }

    if (body.action === "balance") {
      const providerName = String(body.provider ?? "robotik").trim().toLowerCase();
      if (providerName === "zivpe") {
        const provider = new ZivPeProvider();
        if (!provider.isConfigured()) {
          throw new ApiError(
            "ZivPe is not configured. Add ZIVPE_API_TOKEN in Supabase function secrets.",
            503,
            "PROVIDER_NOT_CONFIGURED",
          );
        }
        const result = await provider.checkBalance();
        return json({ ok: true, provider: "zivpe", result });
      }
      if (providerName !== "robotik") {
        throw new ApiError("Unknown provider.", 400, "VALIDATION");
      }
      const operatorId = optionalId(body.operator_id, "operator_id");
      if (!operatorId) throw new ApiError("Operator ID is required.", 400, "VALIDATION");
      const lapuId = optionalId(body.lapu_id, "lapu_id");
      const provider = new RobotikProvider();
      if (!provider.isConfigured()) {
        throw new ApiError(
          "Robotik is not configured. Add ROBOTIK_API_TOKEN in Supabase function secrets.",
          503,
          "PROVIDER_NOT_CONFIGURED",
        );
      }
      const result = await provider.balanceCheck(operatorId, lapuId);
      return json({ ok: true, provider: "robotik", result });
    }

    throw new ApiError("Unknown action.", 400, "UNKNOWN_ACTION");
  } catch (err) {
    return errorResponse(err);
  }
});
