import { ApiError } from "./http.ts";
import type { BillDetails, BillRequest, BillerProvider, PaymentOutcome, PaymentRequest } from "./provider.ts";

type RawResponse = {
  status: number;
  data: Record<string, unknown> | null;
  text: string;
  retryAfterSeconds?: number;
  networkError?: string;
};

type BalanceRow = {
  lapu_id?: number | string;
  lapu_no?: string;
  status?: string;
  balance?: number;
  currency?: string;
  error?: string;
};

export type BalanceResult = {
  status: string;
  operator_id?: number | string;
  operator?: string;
  lapu_count?: number;
  balances: BalanceRow[];
  message?: string;
};

// Robotik is routed for Airtel, Vi and Jio mobile recharge. Every other service
// goes through ZivPe (see provider.ts).
const LIVE_CATEGORIES = new Set(["mobile"]);
const GENERIC_FAILURE =
  "The operator could not complete this recharge. The amount is back in your wallet.";
const PENDING_MESSAGE = "Awaiting confirmation from the operator.";

function str(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function joinTechnical(data: Record<string, unknown> | null, fallback = ""): string {
  if (!data) return fallback;
  const parts = [str(data.message), str(data.detail), str(data.remark)]
    .filter((v, i, arr) => v && arr.indexOf(v) === i);
  const error = str(data.error);
  const text = parts.join(" · ");
  const combined = error ? `${error}: ${text || fallback}` : (text || fallback);
  return combined.slice(0, 600);
}

const SENSITIVE_PROVIDER_TEXT =
  /lapu|token|session|bridge|login|log[- ]?in|allowlist|whitelist|\bip\b|internal|database|server|gateway|upstream|timed? ?out|timeout|insufficient|balance|api[ _-]?key|credential|portal|socket|network|json|html|exception|fatal|no active .{0,40}plan|operator plan|myjio plan|buy or renew|api plan/i;
const OPERATOR_PLAN_OUTAGE =
  /no active .{0,40}plan|operator plan|myjio plan|buy or renew|renew (?:this|the|your) .{0,20}plan|plan .{0,20}(?:expired|inactive|not active)|api plan/i;

/** Safe customer copy when Robotik reports the operator/LAPU plan is inactive. */
export const OPERATOR_UNAVAILABLE_FAILURE =
  "This operator is temporarily unavailable for recharges. Your money has been refunded.";

/** Returns a short failure message that is safe to show to a customer. */
export function safeFailureReason(data: Record<string, unknown> | null): string | undefined {
  if (!data) return undefined;
  const candidates = [str(data.detail), str(data.remark), str(data.message)];
  // Robotik account/plan diagnostics (for example "No active MyJio plan")
  // describe our LAPU subscription, not a customer mistake. Never surface them.
  if (candidates.some((candidate) => candidate && OPERATOR_PLAN_OUTAGE.test(candidate))) {
    return OPERATOR_UNAVAILABLE_FAILURE;
  }
  for (const candidate of candidates) {
    if (!candidate || candidate.length < 4) continue;
    if (SENSITIVE_PROVIDER_TEXT.test(candidate)) continue;
    return candidate.slice(0, 180);
  }
  return undefined;
}

function rupeesString(paise: number): string {
  const rupees = paise / 100;
  if (Number.isInteger(rupees)) return String(rupees);
  return rupees.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function parseRetryAfter(res: Response): number | undefined {
  const header = res.headers.get("retry-after");
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  const date = Date.parse(header);
  if (Number.isFinite(date)) {
    const diff = Math.ceil((date - Date.now()) / 1000);
    if (diff > 0) return diff;
  }
  return undefined;
}

function outcomeRefs(data: Record<string, unknown> | null): Pick<PaymentOutcome, "providerRef" | "rechargeId" | "reqId"> {
  if (!data) return {};
  const out: Pick<PaymentOutcome, "providerRef" | "rechargeId" | "reqId"> = {};
  const txid = str(data.txid);
  if (txid) out.providerRef = txid;
  const rechargeId = str(data.recharge_id);
  if (rechargeId) out.rechargeId = rechargeId;
  const reqId = str(data.req_id);
  if (reqId) out.reqId = reqId;
  return out;
}

/**
 * Robotik (https://robo.pers.in) LAPU / recharge API adapter.
 *
 * Secrets:
 *   ROBOTIK_API_TOKEN  — required; never logged or returned to clients
 *   ROBOTIK_BASE_URL   — optional; defaults to https://robo.pers.in
 */
export class RobotikProvider implements BillerProvider {
  readonly name = "robotik";
  readonly supportsBillFetch = false;
  private readonly base = (Deno.env.get("ROBOTIK_BASE_URL") ?? "https://robo.pers.in").trim().replace(/\/+$/, "");
  private readonly token = (Deno.env.get("ROBOTIK_API_TOKEN") ?? "").trim();

  isConfigured(): boolean {
    return Boolean(this.base && this.token);
  }

  supportsCategory(categoryId: string): boolean {
    return LIVE_CATEGORIES.has(categoryId);
  }

  private timeoutMs(raw: string | undefined, fallback: number): number {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(Math.trunc(parsed), 5_000), 60_000);
  }

  private async call(
    path: string,
    method: "GET" | "POST",
    params: Record<string, string>,
    timeoutMs: number,
  ): Promise<RawResponse> {
    if (!this.token || !this.base) {
      throw new ApiError(
        "Live recharge is not configured. Add ROBOTIK_API_TOKEN in Supabase function secrets.",
        503,
        "PROVIDER_NOT_CONFIGURED",
      );
    }
    const fields = new URLSearchParams({ api_token: this.token, ...params });
    let url = `${this.base}${path}`;
    let init: RequestInit;
    if (method === "GET") {
      url = `${url}?${fields.toString()}`;
      init = {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      };
    } else {
      init = {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: fields.toString(),
        signal: AbortSignal.timeout(timeoutMs),
      };
    }
    try {
      const res = await fetch(url, init);
      const text = await res.text();
      let data: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        }
      } catch {
        data = null;
      }
      if (data && this.token) {
        const serialized = JSON.stringify(data);
        if (serialized.includes(this.token)) {
          try {
            data = JSON.parse(serialized.split(this.token).join("[redacted]"));
          } catch {
            // keep the parsed body if it cannot be re-encoded
          }
        }
      }
      // Never keep the API token if an error body or text echoes the request.
      const safeText = text
        .split(this.token).join("[redacted]")
        .replace(/api_token=[^&\s"']+/gi, "api_token=[redacted]")
        .slice(0, 1200);
      return {
        status: res.status,
        data,
        text: safeText,
        retryAfterSeconds: parseRetryAfter(res),
      };
    } catch (error) {
      const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      const message = raw
        .split(this.token).join("[redacted]")
        .replace(/api_token=[^&\s"')]+/gi, "api_token=[redacted]")
        .replace(/https?:\/\/\S+/gi, "[url]");
      return { status: 0, data: null, text: "", networkError: message };
    }
  }

  private pendingFromError(raw: RawResponse, fallbackTechnical: string): PaymentOutcome {
    return {
      status: "pending",
      message: PENDING_MESSAGE,
      technicalMessage: joinTechnical(raw.data, raw.networkError ?? fallbackTechnical),
      httpStatus: raw.status || undefined,
      retryAfterSeconds: raw.retryAfterSeconds ?? (raw.status === 401 || raw.status === 403 ? 300 : 90),
      raw: raw.data ?? undefined,
    };
  }

  async fetchBill(_input: BillRequest): Promise<BillDetails> {
    throw new ApiError(
      "Bill fetch is not available for Robotik. Only Airtel, Vi and Jio mobile recharge use Robotik.",
      422,
      "BILL_FETCH_UNSUPPORTED",
    );
  }

  async pay(input: PaymentRequest): Promise<PaymentOutcome> {
    if (!input.operatorProviderCode) {
      return {
        status: "failed",
        failureReason: "This operator is not enabled for live recharges yet.",
        technicalMessage: `missing Robotik provider_code for operator ${input.operatorCode ?? "(none)"}`,
      };
    }

    const timeout = this.timeoutMs(Deno.env.get("ROBOTIK_TIMEOUT_MS"), 30_000);
    const raw = await this.call(
      "/api/recharge",
      "POST",
      {
        mobile_no: input.accountRef,
        amount: rupeesString(input.amountPaise),
        operator_id: input.operatorProviderCode,
        ...(input.lapuId ? { lapu_id: input.lapuId } : {}),
        order_id: input.orderNo,
      },
      timeout,
    );

    if (raw.networkError || raw.status === 0) {
      return this.pendingFromError(raw, "Robotik request failed before a response was received");
    }

    if (raw.status === 429) {
      return {
        status: "failed",
        failureReason: "Too many recharge attempts right now. Please try again in a moment.",
        technicalMessage: joinTechnical(raw.data, `HTTP 429${raw.text ? `: ${raw.text}` : ""}`),
        httpStatus: 429,
        retryAfterSeconds: raw.retryAfterSeconds ?? 90,
        raw: raw.data ?? undefined,
      };
    }

    if (raw.status === 409) {
      const technical = joinTechnical(raw.data, raw.text);
      // A duplicate order_id usually means our earlier submission reached
      // Robotik. Never submit again: ask for the status of the same order.
      // Only an expired/blocked LAPU session is a safe, final failure here.
      // Duplicate/conflicting order messages are settled through Status Check
      // on the SAME order_id; never refund or resubmit on an ambiguous 409.
      if (!/session|expired/i.test(technical)) {
        const checked = await this.checkStatus(input.orderNo);
        if (checked.status === "success" || checked.status === "failed") {
          return {
            ...checked,
            raw: checked.raw ?? raw.data ?? undefined,
            httpStatus: checked.status === "pending" ? 409 : checked.httpStatus,
          };
        }
        return {
          status: "pending",
          message: PENDING_MESSAGE,
          technicalMessage: `HTTP 409 duplicate/ambiguous: ${technical}${checked.technicalMessage ? ` · status: ${checked.technicalMessage}` : ""}`,
          httpStatus: 409,
          retryAfterSeconds: checked.retryAfterSeconds ?? 90,
          raw: raw.data ?? undefined,
        };
      }
      return {
        status: "failed",
        failureReason: "The operator session is unavailable right now. Your money has been refunded.",
        technicalMessage: `HTTP 409: ${technical}`,
        httpStatus: 409,
        retryAfterSeconds: raw.retryAfterSeconds,
        raw: raw.data ?? undefined,
      };
    }

    if (!raw.data) {
      if (raw.status >= 500) return this.pendingFromError(raw, `HTTP ${raw.status} invalid response`);
      return {
        status: "failed",
        failureReason: "Recharge service is temporarily unavailable. Your money has been refunded.",
        technicalMessage: `HTTP ${raw.status}: ${raw.text || "invalid response"}`,
        httpStatus: raw.status,
        raw: undefined,
      };
    }

    const title = str(raw.data.status).toLowerCase();
    if (raw.status === 200 && title === "success") {
      return {
        status: "success",
        ...outcomeRefs(raw.data),
        message: "Recharge successful.",
        raw: raw.data,
      };
    }
    if (raw.status === 200 && (title === "failure" || title === "failed")) {
      return {
        status: "failed",
        ...outcomeRefs(raw.data),
        failureReason: safeFailureReason(raw.data) ?? GENERIC_FAILURE,
        technicalMessage: joinTechnical(raw.data, `HTTP 200 ${title}`),
        httpStatus: 200,
        raw: raw.data,
      };
    }
    if (raw.status === 200 && title === "pending") {
      return {
        status: "pending",
        ...outcomeRefs(raw.data),
        message: PENDING_MESSAGE,
        technicalMessage: joinTechnical(raw.data, "HTTP 200 pending"),
        httpStatus: 200,
        raw: raw.data,
      };
    }

    if (raw.status >= 500) {
      return {
        status: "pending",
        ...outcomeRefs(raw.data),
        message: PENDING_MESSAGE,
        technicalMessage: joinTechnical(raw.data, `HTTP ${raw.status}`),
        httpStatus: raw.status,
        retryAfterSeconds: raw.retryAfterSeconds ?? 90,
        raw: raw.data,
      };
    }

    if (raw.status === 401 || raw.status === 403) {
      return {
        status: "failed",
        failureReason: "Recharge service is temporarily unavailable. Your money has been refunded.",
        technicalMessage: `${raw.status === 403 ? "Robotik IP allowlist blocked this server" : "Robotik rejected the API token"} (HTTP ${raw.status}): ${joinTechnical(raw.data)}`,
        httpStatus: raw.status,
        raw: raw.data,
      };
    }

    if (raw.status === 200) {
      return {
        status: "pending",
        ...outcomeRefs(raw.data),
        message: PENDING_MESSAGE,
        technicalMessage: joinTechnical(raw.data, `HTTP 200 unknown status ${title || "(empty)"}`),
        httpStatus: 200,
        raw: raw.data,
      };
    }

    return {
      status: "failed",
      ...outcomeRefs(raw.data),
      failureReason: safeFailureReason(raw.data) ?? "The operator could not process this recharge. Your money has been refunded.",
      technicalMessage: joinTechnical(raw.data, `HTTP ${raw.status}`),
      httpStatus: raw.status,
      retryAfterSeconds: raw.retryAfterSeconds,
      raw: raw.data,
    };
  }

  async checkStatus(providerOrderId: string): Promise<PaymentOutcome> {
    const raw = await this.call(
      "/api/status_check",
      "GET",
      { order_id: providerOrderId },
      15_000,
    );

    if (raw.networkError || raw.status === 0) {
      return this.pendingFromError(raw, "Robotik status check failed before a response was received");
    }
    if (!raw.data) {
      return this.pendingFromError(raw, `HTTP ${raw.status} invalid status response`);
    }

    const title = str(raw.data.status).toLowerCase();
    if (raw.status === 200 && title === "success") {
      return {
        status: "success",
        ...outcomeRefs(raw.data),
        message: "Recharge successful.",
        raw: raw.data,
      };
    }
    if (raw.status === 200 && (title === "failed" || title === "failure")) {
      return {
        status: "failed",
        ...outcomeRefs(raw.data),
        failureReason: safeFailureReason(raw.data) ?? "The recharge failed at the operator. The amount is back in your wallet.",
        technicalMessage: joinTechnical(raw.data, `status_check HTTP 200 ${title}`),
        httpStatus: 200,
        raw: raw.data,
      };
    }
    if (raw.status === 200 && title === "pending") {
      return {
        status: "pending",
        ...outcomeRefs(raw.data),
        message: PENDING_MESSAGE,
        technicalMessage: joinTechnical(raw.data, "status_check HTTP 200 pending"),
        httpStatus: 200,
        raw: raw.data,
      };
    }

    // Any error while asking for status keeps the order pending. Never fail or
    // refund based on an inconclusive status lookup.
    return {
      status: "pending",
      ...outcomeRefs(raw.data),
      message: PENDING_MESSAGE,
      technicalMessage: joinTechnical(raw.data, `status_check HTTP ${raw.status}`),
      httpStatus: raw.status,
      retryAfterSeconds: raw.retryAfterSeconds ?? (raw.status === 429 ? 90 : (raw.status === 401 || raw.status === 403 ? 300 : 90)),
      raw: raw.data,
    };
  }

  async balanceCheck(operatorId: string, lapuId?: string): Promise<BalanceResult> {
    const params: Record<string, string> = { operator_id: operatorId };
    if (lapuId) params.lapu_id = lapuId;
    const raw = await this.call("/api/bal_check", "GET", params, 15_000);

    if (raw.networkError || raw.status === 0) {
      throw new ApiError("Could not reach Robotik for the balance check. Try again.", 502, "PROVIDER_UNREACHABLE");
    }
    if (raw.status === 401) {
      throw new ApiError("Robotik rejected the API token. Update ROBOTIK_API_TOKEN in Supabase secrets.", 502, "PROVIDER_AUTH");
    }
    if (raw.status === 403) {
      throw new ApiError(
        "Robotik blocked this server IP (403). Disable the token's IP allowlist or allowlist the edge egress IP.",
        403,
        "PROVIDER_FORBIDDEN",
      );
    }
    if (raw.status === 404) {
      throw new ApiError("That operator or LAPU was not found in Robotik.", 404, "PROVIDER_NOT_FOUND");
    }
    if (raw.status === 429) {
      const wait = raw.retryAfterSeconds ?? 90;
      throw new ApiError(`Robotik rate limit reached. Try again in ${wait} seconds.`, 429, "PROVIDER_RATE_LIMITED");
    }
    if (raw.status >= 500 || !raw.data) {
      throw new ApiError("Robotik is unavailable right now. Try again shortly.", 502, "PROVIDER_UNAVAILABLE");
    }

    const title = str(raw.data.status).toLowerCase();
    if (title !== "success" && title !== "partial") {
      const detail = joinTechnical(raw.data, "Balance check failed.");
      throw new ApiError(detail, 400, "BALANCE_CHECK_FAILED");
    }
    const balances = Array.isArray(raw.data.balances) ? (raw.data.balances as BalanceRow[]) : [];
    return {
      status: title,
      operator_id: raw.data.operator_id as number | string | undefined,
      operator: str(raw.data.operator) || undefined,
      lapu_count: Number(raw.data.lapu_count ?? balances.length),
      balances,
      message: str(raw.data.message) || undefined,
    };
  }
}
