import { ApiError, json, preflight, readJson, requiredString, toPaise } from "../_shared/http.ts";
import { admin, getSettings } from "../_shared/db.ts";
import { requireCustomer, errorResponse } from "../_shared/auth.ts";
import { getProvider } from "../_shared/provider.ts";

type Body = {
  action?: "fetch-bill" | "create" | "status";
  category_id?: string;
  operator_code?: string;
  biller_id?: string;
  account_ref?: string;
  circle_code?: string;
  plan_id?: number | string | null;
  amount_paise?: number;
  coupon?: string;
  idempotency_key?: string;
  tpin?: string;
  order_id?: string;
};

function friendlyError(message: string): ApiError {
  const m = message.toUpperCase();
  const map: Record<string, [string, number, string]> = {
    INSUFFICIENT_BALANCE: ["Wallet balance is too low. Add money and try again.", 402, "INSUFFICIENT_BALANCE"],
    MAINTENANCE: ["Recharges are paused for maintenance. Please try later.", 503, "MAINTENANCE"],
    SERVICE_UNAVAILABLE: ["This service is not available right now.", 422, "SERVICE_UNAVAILABLE"],
    OPERATOR_UNAVAILABLE: ["This operator is not available right now.", 422, "OPERATOR_UNAVAILABLE"],
    BILLER_UNAVAILABLE: ["This biller is not available right now.", 422, "BILLER_UNAVAILABLE"],
    PLAN_UNAVAILABLE: ["This plan is no longer available.", 422, "PLAN_UNAVAILABLE"],
    PLAN_MISMATCH: ["The selected plan does not match the operator.", 422, "PLAN_MISMATCH"],
    PLAN_AMOUNT_MISMATCH: ["The plan amount changed. Pick the plan again.", 409, "PLAN_CHANGED"],
    AMOUNT_OUT_OF_RANGE: ["Amount is outside the allowed range.", 422, "AMOUNT_OUT_OF_RANGE"],
    INVALID_ACCOUNT: ["Enter a valid account or mobile number.", 422, "INVALID_ACCOUNT"],
    COUPON_INVALID: ["This coupon is not valid.", 422, "COUPON_INVALID"],
    COUPON_EXPIRED: ["This coupon has expired.", 422, "COUPON_EXPIRED"],
    COUPON_MIN_ORDER: ["This coupon needs a higher order value.", 422, "COUPON_MIN_ORDER"],
    COUPON_NOT_FOR_SERVICE: ["This coupon does not apply to this service.", 422, "COUPON_NOT_FOR_SERVICE"],
    COUPON_EXHAUSTED: ["This coupon is no longer available.", 422, "COUPON_EXHAUSTED"],
    COUPON_ALREADY_USED: ["You have already used this coupon.", 422, "COUPON_ALREADY_USED"],
    ORDER_NOT_FOUND: ["Order not found.", 404, "ORDER_NOT_FOUND"],
    NOT_CONFIGURED: ["The app is not configured yet.", 500, "NOT_CONFIGURED"],
  };
  for (const [key, [msg, status, code]] of Object.entries(map)) {
    if (m.includes(key)) return new ApiError(msg, status, code);
  }
  return new ApiError("Could not complete this payment.", 400, "PAYMENT_FAILED");
}

async function orderPayload(orderId: string, userId: string) {
  // Read the order row without embedded PostgREST relationships. Relationship
  // embedding can fail when a project has extra foreign keys or stale schema
  // cache, even though the transaction itself has already completed.
  const { data: row, error } = await admin
    .from("orders")
    .select(
      "id,order_no,user_id,category_id,operator_code,biller_id,account_ref,circle_code,plan_id,amount_paise,cashback_paise,commission_paise,coupon_code,status,provider,provider_ref,failure_reason,created_at,completed_at,meta",
    )
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("order lookup failed", error.code, error.message);
    throw new ApiError("Payment completed, but its receipt could not be loaded. Open Orders to view it.", 500, "ORDER_LOAD_FAILED");
  }
  if (!row) throw new ApiError("Order not found.", 404, "ORDER_NOT_FOUND");

  const [categoryResult, billerResult, operatorResult] = await Promise.all([
    admin.from("categories").select("name,icon").eq("id", row.category_id).maybeSingle(),
    row.biller_id
      ? admin.from("billers").select("name").eq("id", row.biller_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    row.operator_code
      ? admin.from("operators").select("name").eq("code", row.operator_code).eq("category_id", row.category_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const relatedError of [categoryResult.error, billerResult.error, operatorResult.error]) {
    if (relatedError) console.error("order receipt detail lookup failed", relatedError.code, relatedError.message);
  }

  return {
    ...row,
    category_name: categoryResult.data?.name ?? row.category_id,
    category_icon: categoryResult.data?.icon ?? "receipt",
    biller_name: billerResult.data?.name ?? "",
    operator_name: operatorResult.data?.name ?? "",
  };
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  try {
    const customer = await requireCustomer(req);
    const settings = await getSettings();
    if (settings.maintenance_mode) {
      throw new ApiError(settings.maintenance_message, 503, "MAINTENANCE");
    }

    const body = await readJson<Body>(req);
    const action = body.action;

    if (action === "status") {
      const orderId = requiredString(body.order_id, "order_id");
      return json({ ok: true, order: await orderPayload(orderId, customer.id) });
    }

    const categoryId = requiredString(body.category_id, "category_id", 2, 40);
    const { data: category } = await admin
      .from("categories")
      .select("id,name,kind,is_active")
      .eq("id", categoryId)
      .maybeSingle();
    if (!category || !category.is_active) {
      throw new ApiError("This service is not available.", 422, "SERVICE_UNAVAILABLE");
    }

    let biller: { id: string; name: string; code: string; supports_fetch: boolean } | null = null;
    if (body.biller_id) {
      const { data } = await admin
        .from("billers")
        .select("id,name,code,supports_fetch,category_id,is_active")
        .eq("id", body.biller_id)
        .maybeSingle();
      if (!data || !data.is_active || data.category_id !== categoryId) {
        throw new ApiError("This biller is not available.", 422, "BILLER_UNAVAILABLE");
      }
      biller = data;
    }

    const provider = getProvider(settings.provider_mode);

    if (action === "fetch-bill") {
      if (!biller) throw new ApiError("Choose a biller first.", 400, "BILLER_REQUIRED");
      if (!biller.supports_fetch) {
        throw new ApiError("Enter the amount shown in your bill.", 422, "BILL_FETCH_UNSUPPORTED");
      }
      const accountRef = requiredString(body.account_ref, "account_ref", 3, 64);
      const bill = await provider.fetchBill({
        categoryId,
        categoryName: category.name,
        billerCode: biller.code,
        billerName: biller.name,
        accountRef,
      });
      return json({ ok: true, bill });
    }

    if (action === "create") {
      const accountRef = requiredString(body.account_ref, "account_ref", 3, 64);
      const amount = toPaise(body.amount_paise);
      const idempotencyKey = requiredString(body.idempotency_key, "idempotency_key", 8, 80);

      const { count } = await admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("user_id", customer.id)
        .gte("created_at", new Date(Date.now() - 60_000).toISOString());
      if ((count ?? 0) >= 6) {
        throw new ApiError("Too many attempts. Wait a minute and try again.", 429, "ORDER_RATE_LIMIT");
      }

      if (customer.tpin_hash) {
        const tpin = String(body.tpin ?? "");
        if (!/^\d{4}$/.test(tpin)) throw new ApiError("Enter your 4-digit TPIN.", 400, "TPIN_REQUIRED");
        const { data: ok } = await admin.rpc("verify_tpin", { p_user: customer.id, p_pin: tpin });
        if (ok !== true) throw new ApiError("Incorrect TPIN.", 401, "INVALID_TPIN");
      } else {
        throw new ApiError("Set a 4-digit TPIN before making your first payment.", 412, "TPIN_NOT_SET");
      }

      const planId = body.plan_id === null || body.plan_id === undefined || body.plan_id === ""
        ? null
        : Number(body.plan_id);
      const meta: Record<string, unknown> = {
        account_ref: accountRef,
        category_kind: category.kind,
      };
      if (biller) meta.biller_code = biller.code;

      const { data: started, error: startError } = await admin.rpc("start_recharge", {
        p_user: customer.id,
        p_category: categoryId,
        p_operator: body.operator_code ? String(body.operator_code) : null,
        p_biller: biller?.id ?? null,
        p_account: accountRef,
        p_circle: body.circle_code ? String(body.circle_code) : null,
        p_plan: planId,
        p_amount: amount,
        p_coupon: body.coupon ? String(body.coupon) : null,
        p_idempotency: idempotencyKey,
        p_meta: meta,
      });
      if (startError) throw friendlyError(startError.message);

      const order = started as Record<string, unknown>;
      const orderId = String(order.id);
      const orderNo = String(order.order_no);
      const payableAmount = Number(order.meta && typeof order.meta === "object"
        ? (order.meta as Record<string, unknown>).payable_amount_paise
        : undefined) || amount;

      let pay;
      try {
        pay = await provider.pay({
          categoryId,
          categoryName: category.name,
          billerCode: biller?.code,
          operatorCode: body.operator_code ? String(body.operator_code) : undefined,
          accountRef,
          amountPaise: payableAmount,
          orderNo,
        });
      } catch (providerError) {
        console.error("provider threw", providerError);
        pay = {
          success: false,
          providerRef: "",
          failureReason: "The biller could not be reached. Your money has been refunded.",
        };
      }

      const { data: finished, error: finishError } = await admin.rpc("finish_recharge", {
        p_order: orderId,
        p_success: pay.success,
        p_provider_ref: pay.providerRef || null,
        p_failure: pay.failureReason ?? null,
      });
      if (finishError) console.error("finish_recharge failed", finishError);

      return json({
        ok: true,
        order: await orderPayload(orderId, customer.id),
        wallet_balance: (finished as { wallet_balance?: number } | null)?.wallet_balance ??
          order.wallet_balance,
      });
    }

    throw new ApiError("Unknown action.", 400, "UNKNOWN_ACTION");
  } catch (err) {
    return errorResponse(err);
  }
});
