import { ApiError, json, preflight, readJson, requiredString, toPaise } from "../_shared/http.ts";
import { admin, audit, getSettings } from "../_shared/db.ts";
import { requireCustomer, errorResponse } from "../_shared/auth.ts";
import { getProvider, type PaymentOutcome } from "../_shared/provider.ts";
import {
  auditOutcome,
  recordOutcome,
  syncProviderOrder,
  type ProviderOrderRow,
} from "../_shared/settlement.ts";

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
    SERVICE_COMING_SOON: ["This service is coming soon.", 422, "SERVICE_UNAVAILABLE"],
    SERVICE_UNAVAILABLE: ["This service is not available right now.", 422, "SERVICE_UNAVAILABLE"],
    OPERATOR_COMING_SOON: ["This operator is coming soon.", 422, "OPERATOR_UNAVAILABLE"],
    OPERATOR_UNAVAILABLE: ["This operator is not available right now.", 422, "OPERATOR_UNAVAILABLE"],
    BILLER_COMING_SOON: ["This biller is coming soon.", 422, "BILLER_UNAVAILABLE"],
    BILLER_UNAVAILABLE: ["This biller is not available right now.", 422, "BILLER_UNAVAILABLE"],
    PLAN_COMING_SOON: ["This plan is coming soon.", 422, "PLAN_UNAVAILABLE"],
    CIRCLE_COMING_SOON: ["Plans in this region are coming soon.", 422, "CIRCLE_UNAVAILABLE"],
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
  // Provider payload/message columns are intentionally not returned here.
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

async function claimProvider(orderId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("claim_recharge_provider", { p_order: orderId });
  if (error) {
    console.error("claim_recharge_provider failed", error.code, error.message);
    throw new ApiError("Could not start the recharge with the provider.", 500, "PROVIDER_CLAIM_FAILED");
  }
  return data === true;
}

async function setOrderProvider(
  orderId: string,
  provider: string,
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await admin.rpc("set_recharge_provider", {
    p_order: orderId,
    p_provider: provider,
  });
  if (error) {
    console.error("set_recharge_provider failed", error.code, error.message);
    return { ok: false, error: error.message };
  }
  return { ok: data === true };
}

/** Mobile providers have separate codes for low amounts (e.g. Airtel 10-299). */
function operatorProviderCode(
  providerName: string,
  operator: {
    provider_code: string | null;
    zivpe_code?: string | null;
    zivpe_code_low?: string | null;
    zivpe_code_min_paise?: number | string | null;
    zivpe_code_low_min_paise?: number | string | null;
    zivpe_low_max_paise?: number | string | null;
  } | null,
  amountPaise: number,
): string | undefined {
  if (!operator) return undefined;
  if (providerName === "robotik") return operator.provider_code?.trim() || undefined;

  const lowMin = Number(operator.zivpe_code_low_min_paise ?? 0);
  const lowMax = Number(operator.zivpe_low_max_paise ?? 0);
  if (operator.zivpe_code_low && lowMax > 0 && amountPaise <= lowMax) {
    if (lowMin > 0 && amountPaise < lowMin) return undefined;
    return operator.zivpe_code_low.trim() || undefined;
  }

  const mainMin = Number(operator.zivpe_code_min_paise ?? 0);
  if (mainMin > 0 && amountPaise < mainMin) return undefined;
  return operator.zivpe_code?.trim() || undefined;
}

function redactSecrets(message: string): string {
  let safe = message;
  for (
    const key of ["ROBOTIK_API_TOKEN", "ZIVPE_API_TOKEN", "ZIVPE_STATIC_IP"]
  ) {
    const secret = (Deno.env.get(key) ?? "").trim();
    if (secret) safe = safe.split(secret).join("[redacted]");
  }
  return safe
    .replace(/(?:api_)?token=[^&\s"']+/gi, (match) => `${match.split("=")[0]}=[redacted]`)
    .replace(/https?:\/\/\S+/gi, "[url]");
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);

  let body: Body | null = null;
  try {
    const customer = await requireCustomer(req);
    const settings = await getSettings();
    body = await readJson<Body>(req);
    const action = body.action;

    if (action === "status") {
      const orderId = requiredString(body.order_id, "order_id", 8, 64);
      const { data: row, error } = await admin
        .from("orders")
        .select("id,order_no,status,provider,provider_order_id,provider_submitted_at")
        .eq("id", orderId)
        .eq("user_id", customer.id)
        .maybeSingle();
      if (error) {
        console.error("status order lookup failed", error.code, error.message);
        throw new ApiError("Could not load this order.", 500, "ORDER_LOAD_FAILED");
      }
      if (!row) throw new ApiError("Order not found.", 404, "ORDER_NOT_FOUND");
      if (
        row.status === "processing" &&
        (row.provider === "robotik" || row.provider === "zivpe") &&
        row.provider_submitted_at
      ) {
        try {
          await syncProviderOrder(row as ProviderOrderRow);
        } catch (err) {
          console.error("status sync failed", err);
        }
      }
      return json({ ok: true, order: await orderPayload(orderId, customer.id) });
    }

    if (settings.maintenance_mode) {
      throw new ApiError(settings.maintenance_message, 503, "MAINTENANCE");
    }

    const categoryId = requiredString(body.category_id, "category_id", 2, 40);
    const { data: category } = await admin
      .from("categories")
      .select("id,name,kind,is_active,is_coming_soon")
      .eq("id", categoryId)
      .maybeSingle();
    if (!category || !category.is_active || category.is_coming_soon) {
      throw new ApiError(
        category?.is_coming_soon ? "This service is coming soon." : "This service is not available.",
        422,
        "SERVICE_UNAVAILABLE",
      );
    }

    let biller: {
      id: string;
      name: string;
      code: string;
      supports_fetch: boolean;
      provider_code: string | null;
    } | null = null;
    if (body.biller_id) {
      const { data } = await admin
        .from("billers")
        .select("id,name,code,supports_fetch,category_id,is_active,is_coming_soon,provider_code")
        .eq("id", body.biller_id)
        .maybeSingle();
      if (!data || !data.is_active || data.is_coming_soon || data.category_id !== categoryId) {
        throw new ApiError(
          data?.is_coming_soon ? "This biller is coming soon." : "This biller is not available.",
          422,
          "BILLER_UNAVAILABLE",
        );
      }
      biller = data;
    }

    let operator: {
      code: string;
      name: string;
      provider_code: string | null;
      robotik_lapu_id?: string | null;
      zivpe_code: string | null;
      zivpe_code_low: string | null;
      zivpe_code_min_paise: number | string | null;
      zivpe_code_low_min_paise: number | string | null;
      zivpe_low_max_paise: number | string | null;
    } | null = null;
    if (body.operator_code) {
      const operatorCode = requiredString(body.operator_code, "operator_code", 1, 40);
      const { data } = await admin
        .from("operators")
        .select("code,name,provider_code,robotik_lapu_id,zivpe_code,zivpe_code_low,zivpe_code_min_paise,zivpe_code_low_min_paise,zivpe_low_max_paise,category_id,is_active,is_coming_soon")
        .eq("code", operatorCode)
        .eq("category_id", categoryId)
        .maybeSingle();
      if (!data || !data.is_active || data.is_coming_soon) {
        throw new ApiError(
          data?.is_coming_soon ? "This operator is coming soon." : "This operator is not available right now.",
          422,
          "OPERATOR_UNAVAILABLE",
        );
      }
      operator = data;
    }

    const provider = getProvider(settings.provider_mode, {
      categoryId,
      operatorCode: operator?.code ?? (body.operator_code ? String(body.operator_code) : null),
    });

    if (action === "fetch-bill") {
      if (!provider.supportsBillFetch) {
        throw new ApiError(
          "Bill fetch is not available for this service. Enter the amount shown in your bill.",
          422,
          "BILL_FETCH_UNSUPPORTED",
        );
      }
      if (!biller) throw new ApiError("Choose a biller first.", 400, "BILLER_REQUIRED");
      if (!biller.supports_fetch) {
        throw new ApiError("Enter the amount shown in your bill.", 422, "BILL_FETCH_UNSUPPORTED");
      }
      if (settings.provider_mode === "live" && !biller.provider_code) {
        throw new ApiError(
          "Bill fetch is not available for this biller. Enter the amount shown in your bill.",
          422,
          "BILL_FETCH_UNSUPPORTED",
        );
      }
      const accountRef = requiredString(body.account_ref, "account_ref", 3, 64);
      const bill = await provider.fetchBill({
        categoryId,
        categoryName: category.name,
        billerCode: biller.code,
        billerName: biller.name,
        billerProviderCode: biller.provider_code ?? undefined,
        accountRef,
      });
      // Keep the customer name with our own order data so bill_pay can send
      // it without trusting a client-supplied value or changing the app.
      try {
        const { error: cacheError } = await admin.from("bill_fetch_cache").upsert({
          user_id: customer.id,
          category_id: categoryId,
          biller_id: biller.id,
          account_ref: accountRef,
          customer_name: bill.customer_name,
          due_paise: bill.due_paise,
          bill_number: bill.bill_number,
          due_date: bill.due_date,
          provider: provider.name,
          fetched_at: new Date().toISOString(),
        }, { onConflict: "user_id,category_id,biller_id,account_ref" });
        if (cacheError) {
          console.error("bill_fetch_cache upsert failed", cacheError.code, cacheError.message);
        }
      } catch (cacheErr) {
        console.error("bill_fetch_cache upsert threw", cacheErr);
      }
      return json({ ok: true, bill });
    }

    if (action === "create") {
      const accountRef = requiredString(body.account_ref, "account_ref", 3, 64);
      const amount = toPaise(body.amount_paise);
      const idempotencyKey = requiredString(body.idempotency_key, "idempotency_key", 8, 80);

      if (settings.provider_mode === "live") {
        if (!provider.supportsCategory(categoryId)) {
          throw new ApiError(
            "This service is not available right now.",
            422,
            "SERVICE_UNAVAILABLE",
          );
        }
        if (!provider.isConfigured()) {
          throw new ApiError(
            "Live payments are not configured yet. Add the provider token in Supabase function secrets.",
            503,
            "PROVIDER_NOT_CONFIGURED",
          );
        }
        if (category.kind === "plan") {
          if (!operator) {
            throw new ApiError("Choose an operator first.", 422, "OPERATOR_UNAVAILABLE");
          }
          if (!operatorProviderCode(provider.name, operator, amount)) {
            throw new ApiError(
              "This operator is not enabled for live payments yet.",
              422,
              "OPERATOR_UNAVAILABLE",
            );
          }
        } else if (category.kind === "biller") {
          if (!biller) {
            throw new ApiError("Choose a biller first.", 400, "BILLER_REQUIRED");
          }
          if (!biller.provider_code) {
            throw new ApiError(
              "This biller is not enabled for live payments yet.",
              422,
              "BILLER_UNAVAILABLE",
            );
          }
        }
      }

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
      if (planId !== null) {
        if (!Number.isSafeInteger(planId) || planId <= 0) {
          throw new ApiError("Choose a valid plan.", 400, "INVALID_PLAN");
        }
        const { data: plan, error: planError } = await admin
          .from("plans")
          .select("id,operator_code,circle_code,is_active,is_coming_soon")
          .eq("id", planId)
          .maybeSingle();
        if (planError) throw new ApiError("Could not verify this plan.", 500, "PLAN_LOOKUP_FAILED");
        if (!plan || !plan.is_active || plan.is_coming_soon || plan.operator_code !== (operator?.code ?? body.operator_code)) {
          throw new ApiError(
            plan?.is_coming_soon ? "This plan is coming soon." : "This plan is not available.",
            422,
            "PLAN_UNAVAILABLE",
          );
        }
        if (plan.circle_code) {
          const { data: circle, error: circleError } = await admin
            .from("circles")
            .select("code,is_coming_soon")
            .eq("code", plan.circle_code)
            .maybeSingle();
          if (circleError) throw new ApiError("Could not verify the plan region.", 500, "CIRCLE_LOOKUP_FAILED");
          if (circle?.is_coming_soon) {
            throw new ApiError("This plan region is coming soon.", 422, "CIRCLE_UNAVAILABLE");
          }
        }
      }
      const meta: Record<string, unknown> = {
        account_ref: accountRef,
        category_kind: category.kind,
      };
      if (biller) meta.biller_code = biller.code;

      const { data: started, error: startError } = await admin.rpc("start_recharge", {
        p_user: customer.id,
        p_category: categoryId,
        p_operator: operator?.code ?? (body.operator_code ? String(body.operator_code) : null),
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
      const replayed = order.replayed === true;
      let walletBalance = typeof order.wallet_balance === "number" ? order.wallet_balance : null;
      const currentStatus = String(order.status ?? "");
      const alreadySubmitted = Boolean(order.provider_submitted_at);

      // Replayed taps and already-submitted orders must never call the provider
      // again: our order number is the provider idempotency key
      // (Robotik order_id / ZivPe api_order_id) and uncertain results are
      // settled through status checks or the ZivPe callback instead.
      if (currentStatus !== "processing" || (replayed && alreadySubmitted)) {
        return json({
          ok: true,
          order: await orderPayload(orderId, customer.id),
          wallet_balance: walletBalance,
        });
      }

      // Record the routed provider before the provider is claimed. Robotik is
      // used for Airtel/Vi/Jio mobile recharge; every other service uses ZivPe.
      if (!alreadySubmitted) {
        const routed = await setOrderProvider(orderId, provider.name);
        if (!routed.ok && routed.error) {
          const failedOutcome: PaymentOutcome = {
            status: "failed",
            failureReason: "Payment service is temporarily unavailable. Your money has been refunded.",
            technicalMessage: `set_recharge_provider failed: ${redactSecrets(routed.error)}`,
          };
          await auditOutcome("order.provider_submit", orderId, orderNo, failedOutcome, {
            provider: provider.name,
          });
          const recorded = await recordOutcome(orderId, orderNo, failedOutcome, provider.name);
          if (recorded && typeof recorded.wallet_balance === "number") {
            walletBalance = recorded.wallet_balance;
          }
          return json({
            ok: true,
            order: await orderPayload(orderId, customer.id),
            wallet_balance: walletBalance,
          });
        }
        if (!routed.ok) {
          return json({
            ok: true,
            order: await orderPayload(orderId, customer.id),
            wallet_balance: walletBalance,
          });
        }
      }

      const claimed = await claimProvider(orderId);
      if (!claimed) {
        return json({
          ok: true,
          order: await orderPayload(orderId, customer.id),
          wallet_balance: walletBalance,
        });
      }

      const grossAmount = Number(order.amount_paise);
      let customerName: string | undefined;
      if (category.kind !== "plan" && biller) {
        try {
          const { data: cached } = await admin
            .from("bill_fetch_cache")
            .select("customer_name,fetched_at")
            .eq("user_id", customer.id)
            .eq("category_id", categoryId)
            .eq("biller_id", biller.id)
            .eq("account_ref", accountRef)
            .maybeSingle();
          const fetchedAt = cached?.fetched_at ? Date.parse(String(cached.fetched_at)) : NaN;
          if (
            cached?.customer_name &&
            Number.isFinite(fetchedAt) &&
            Date.now() - fetchedAt <= 30 * 60_000
          ) {
            customerName = String(cached.customer_name);
          }
        } catch (cacheErr) {
          console.error("bill_fetch_cache lookup failed", cacheErr);
        }
      }

      let outcome: PaymentOutcome;
      try {
        outcome = await provider.pay({
          categoryId,
          categoryName: category.name,
          billerCode: biller?.code,
          billerProviderCode: biller?.provider_code ?? undefined,
          operatorCode: operator?.code,
          operatorProviderCode: operatorProviderCode(provider.name, operator, grossAmount),
          lapuId: provider.name === "robotik" ? operator?.robotik_lapu_id?.trim() || undefined : undefined,
          customerName,
          accountRef,
          amountPaise: grossAmount,
          orderNo,
          orderId,
        });
      } catch (providerError) {
        const rawTechnical = providerError instanceof Error ? providerError.message : String(providerError);
        const technical = redactSecrets(rawTechnical);
        console.error("provider threw", technical);
        await audit({
          action: "order.provider_exception",
          entity: "order",
          entity_id: orderId,
          details: {
            order_no: Number(orderNo) || orderNo,
            provider: provider.name,
            message: technical,
          },
        });
        if (providerError instanceof ApiError && providerError.code === "PROVIDER_NOT_CONFIGURED") {
          outcome = {
            status: "failed",
            failureReason: "Payment service is not available right now. Your money has been refunded.",
            technicalMessage: technical,
          };
        } else if (settings.provider_mode === "live") {
          outcome = {
            status: "pending",
            message: "Awaiting confirmation from the operator.",
            technicalMessage: technical,
            retryAfterSeconds: provider.name === "zivpe" ? 30 : 90,
          };
        } else {
          outcome = {
            status: "failed",
            failureReason: "The biller could not be reached. Your money has been refunded.",
            technicalMessage: technical,
          };
        }
      }

      await auditOutcome("order.provider_submit", orderId, orderNo, outcome, {
        provider: provider.name,
        operator_code: operator?.code ?? null,
        provider_operator_id: operatorProviderCode(provider.name, operator, grossAmount) ?? null,
        robotik_lapu_id: provider.name === "robotik" ? operator?.robotik_lapu_id ?? null : null,
      });
      const recorded = await recordOutcome(orderId, orderNo, outcome, provider.name);
      if (recorded && typeof recorded.wallet_balance === "number") {
        walletBalance = recorded.wallet_balance;
      }

      return json({
        ok: true,
        order: await orderPayload(orderId, customer.id),
        wallet_balance: walletBalance,
      });
    }

    throw new ApiError("Unknown action.", 400, "UNKNOWN_ACTION");
  } catch (err) {
    return errorResponse(err);
  }
});
