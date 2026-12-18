import { ApiError } from "./http.ts";
import { admin, audit } from "./db.ts";
import { getProviderForOrder, type PaymentOutcome } from "./provider.ts";

export type ProviderOrderRow = {
  id: string;
  order_no: number | string;
  status: string;
  provider: string;
  provider_order_id: string | null;
  provider_submitted_at: string | null;
};

export type RecordedResult = {
  status?: string;
  ignored?: boolean;
  wallet_balance?: number;
};

/** Whitelisted provider response fields safe to keep on the order row.
 * The customer can read their own order row through PostgREST, so internal
 * details (LAPU numbers/balances, raw upstream errors, tokens) never go here. */
export function sanitizedProviderPayload(
  raw?: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  const out: Record<string, unknown> = { ...extra };
  if (!raw) return out;
  for (
    const key of [
      "status",
      "txid",
      "req_id",
      "amount",
      "offer",
      "recharge_id",
      "operator_id",
      "operator_name",
      "state_id",
    ]
  ) {
    if (raw[key] !== undefined && raw[key] !== null) out[key] = raw[key];
  }
  return out;
}

export async function auditOutcome(
  action: string,
  orderId: string,
  orderNo: string,
  outcome: PaymentOutcome,
  extra: Record<string, unknown> = {},
) {
  try {
    await audit({
      action,
      entity: "order",
      entity_id: orderId,
      details: {
        order_no: Number(orderNo) || orderNo,
        outcome: outcome.status,
        http_status: outcome.httpStatus ?? null,
        technical: outcome.technicalMessage ?? null,
        failure: outcome.failureReason ?? null,
        txid: outcome.providerRef ?? null,
        recharge_id: outcome.rechargeId ?? null,
        req_id: outcome.reqId ?? null,
        retry_after_seconds: outcome.retryAfterSeconds ?? null,
        ...extra,
      },
    });
  } catch {
    // audit failures must never block money settlement
  }
}

export async function recordOutcome(
  orderId: string,
  orderNo: string,
  outcome: PaymentOutcome,
): Promise<RecordedResult | null> {
  const dbOutcome = outcome.status === "failed" ? "failure" : outcome.status;
  const failure = outcome.status === "failed"
    ? (outcome.failureReason ??
      "The operator could not complete this recharge. The amount is back in your wallet.")
    : null;
  const providerMessage = outcome.status === "pending"
    ? (outcome.message ?? "Awaiting confirmation from the operator.")
    : outcome.status === "failed"
    ? failure
    : (outcome.message ?? "Recharge successful.");
  const { data, error } = await admin.rpc("record_provider_result", {
    p_order: orderId,
    p_outcome: dbOutcome,
    p_provider_ref: outcome.providerRef ?? null,
    p_failure: failure,
    p_provider_status: outcome.status,
    p_provider_message: providerMessage,
    p_recharge_id: outcome.rechargeId ?? null,
    p_req_id: outcome.reqId ?? null,
    p_payload: sanitizedProviderPayload(outcome.raw, { outcome: outcome.status }),
    p_next_check_seconds: outcome.retryAfterSeconds ?? 90,
  });
  if (error) {
    console.error("record_provider_result failed", error.code, error.message);
    await auditOutcome("order.provider_record_failed", orderId, orderNo, outcome, {
      db_error: error.message,
    });
    return null;
  }
  return (data ?? null) as RecordedResult | null;
}

/**
 * Asks Robotik for the state of a pending order. Throttled server-side to once
 * every 90 seconds per order (Robotik's rate limit). Never fails a pending
 * order because of a lookup error.
 *
 * Returns true when a status check was actually attempted (and recorded),
 * false when the throttle or order state prevented it.
 */
export async function syncRobotikOrder(row: ProviderOrderRow): Promise<boolean> {
  if (row.provider !== "robotik" || !row.provider_submitted_at) return false;
  const { data: claimed, error } = await admin.rpc("claim_status_check", {
    p_order: row.id,
    p_min_seconds: 90,
  });
  if (error) {
    console.error("claim_status_check failed", error.code, error.message);
    return false;
  }
  if (claimed !== true) return false;

  const orderNo = String(row.order_no ?? "");
  const providerOrderId = row.provider_order_id ?? orderNo;
  const adapter = getProviderForOrder(row.provider);
  let outcome: PaymentOutcome;
  if (!adapter?.checkStatus) {
    outcome = {
      status: "pending",
      message: "Awaiting confirmation from the operator.",
      technicalMessage: "No status-check adapter is available for this order.",
      retryAfterSeconds: 300,
    };
  } else if (!adapter.isConfigured()) {
    outcome = {
      status: "pending",
      message: "Awaiting confirmation from the operator.",
      technicalMessage: "ROBOTIK_API_TOKEN is not configured; status check skipped.",
      retryAfterSeconds: 300,
    };
  } else {
    try {
      outcome = await adapter.checkStatus(providerOrderId);
    } catch (err) {
      const technical = err instanceof Error ? err.message : String(err);
      if (err instanceof ApiError && err.code === "PROVIDER_NOT_CONFIGURED") {
        outcome = {
          status: "pending",
          message: "Awaiting confirmation from the operator.",
          technicalMessage: technical,
          retryAfterSeconds: 300,
        };
      } else {
        outcome = {
          status: "pending",
          message: "Awaiting confirmation from the operator.",
          technicalMessage: technical,
          retryAfterSeconds: 300,
        };
      }
    }
  }
  if (outcome.status !== "pending") {
    await auditOutcome("order.provider_status_checked", row.id, orderNo, outcome, {
      provider: row.provider,
      provider_order_id: providerOrderId,
    });
  }
  await recordOutcome(row.id, orderNo, outcome);
  return true;
}
