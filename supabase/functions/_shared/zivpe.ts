import { ApiError } from "./http.ts";
import type { BillDetails, BillRequest, BillerProvider, PaymentOutcome, PaymentRequest } from "./provider.ts";

type RawResponse = {
  status: number;
  data: Record<string, unknown> | null;
  text: string;
  retryAfterSeconds?: number;
  networkError?: string;
};

export type ZivPeBalanceResult = {
  status: string;
  wallet_balance?: number;
  message?: string;
};

const RECHARGE_CATEGORIES = new Set(["mobile", "dth"]);
const DEFAULT_ENABLED_CATEGORIES = [
  "mobile",
  "dth",
  "datacard",
  "broadband",
  "postpaid",
  "electricity",
  "loan",
];

const PENDING_MESSAGE = "Awaiting confirmation from the operator.";
const GENERIC_FAILURE =
  "The operator could not complete this payment. Your money is back in your wallet.";
const SERVICE_UNAVAILABLE =
  "This service is temporarily unavailable. Your money has been refunded.";
const INVALID_DETAILS =
  "Please check the mobile number or account details and try again.";

function str(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function rupeesString(paise: number): string {
  const rupees = paise / 100;
  if (Number.isInteger(rupees)) return String(rupees);
  return rupees.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function toPaise(value: unknown): number | null {
  const rupees = asNumber(value);
  if (rupees === undefined || rupees < 0) return null;
  return Math.round(rupees * 100);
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

function isEnabledErrorText(text: string): boolean {
  return /duplicate|already (?:used|exists)|api[_ ]?order[_ ]?id.{0,20}(?:used|exist)|order id.{0,20}(?:used|exist)/i.test(
    text,
  );
}

function joinTechnical(data: Record<string, unknown> | null, fallback = ""): string {
  if (!data) return fallback;
  const parts = [
    str(data.error_msg),
    str(data.message),
    str(data.remark),
    str(data.code),
  ].filter((v, i, arr) => v && arr.indexOf(v) === i);
  return (parts.join(" · ") || fallback).slice(0, 600);
}

/** Customer-safe copy for a ZivPe failure. Raw provider diagnostics never
 * reach the customer, and wallet/IP/token/plan messages are always hidden. */
export function safeZivPeFailure(data: Record<string, unknown> | null): string {
  const text = joinTechnical(data, "");
  if (!text) return GENERIC_FAILURE;
  if (/invalid (?:mobile|number|account|customer|amount|parameter)|not a valid|wrong (?:number|account|mobile)|bad request|missing (?:number|amount|param)/i.test(text)) {
    return INVALID_DETAILS;
  }
  if (/not allowed|not enabled|offline|disabled|not active|unavailable|maintenance|service/i.test(text)) {
    return SERVICE_UNAVAILABLE;
  }
  return GENERIC_FAILURE;
}

function isServiceUnavailable(raw: RawResponse): boolean {
  const text = `${str(raw.data?.code)} ${str(raw.data?.error_msg)}`;
  return /SERVICE_NOT_ALLOWED|not allowed|not enabled|not active/i.test(text);
}

/**
 * ZivPe (https://zivpe.in) partner API adapter.
 *
 * Secrets:
 *   ZIVPE_API_TOKEN     — required; 48-character partner token, never logged
 *   ZIVPE_BASE_URL      — optional; defaults to https://zivpe.in/api/api_service
 *   ZIVPE_STATIC_IP     — optional; sent as X-Static-IP and static_ip
 *   ZIVPE_ENABLED_CATEGORIES — optional comma list overriding the services
 *                              currently enabled on the token
 *
 * Amounts are always stored in paise inside Pay2Smart and converted to rupees
 * only at this boundary. `api_order_id` is our order number; a pending order
 * is settled by check_status or the callback and is never resubmitted.
 */
export class ZivPeProvider implements BillerProvider {
  readonly name = "zivpe";
  readonly supportsBillFetch = true;
  private readonly base = (Deno.env.get("ZIVPE_BASE_URL") ?? "https://zivpe.in/api/api_service")
    .trim()
    .replace(/\/+$/, "");
  private readonly token = (Deno.env.get("ZIVPE_API_TOKEN") ?? "").trim();
  private readonly staticIp = (Deno.env.get("ZIVPE_STATIC_IP") ?? "").trim();
  private readonly enabled = this.readEnabledCategories();

  isConfigured(): boolean {
    return Boolean(this.base && this.token);
  }

  supportsCategory(categoryId: string): boolean {
    return this.enabled.has(categoryId);
  }

  private readEnabledCategories(): Set<string> {
    const raw = (Deno.env.get("ZIVPE_ENABLED_CATEGORIES") ?? "").trim();
    const list = raw
      ? raw.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean)
      : DEFAULT_ENABLED_CATEGORIES;
    return new Set(list);
  }

  private timeoutMs(raw: string | undefined, fallback: number): number {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(Math.trunc(parsed), 5_000), 120_000);
  }

  private redact(value: string): string {
    return value
      .split(this.token).join("[redacted]")
      .replace(/token=[^&\s"'<>]+/gi, "token=[redacted]")
      .replace(/https?:\/\/\S+/gi, "[url]");
  }

  private async call(
    endpoint: string,
    params: Record<string, string>,
    timeoutMs: number,
  ): Promise<RawResponse> {
    if (!this.token || !this.base) {
      throw new ApiError(
        "Live payments are not configured. Add ZIVPE_API_TOKEN in Supabase function secrets.",
        503,
        "PROVIDER_NOT_CONFIGURED",
      );
    }
    const body: Record<string, string> = { token: this.token, ...params };
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    if (this.staticIp) {
      body.static_ip = this.staticIp;
      headers["X-Static-IP"] = this.staticIp;
    }
    try {
      const res = await fetch(`${this.base}/${endpoint}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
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
            // keep parsed body if it cannot be re-encoded
          }
        }
      }
      return {
        status: res.status,
        data,
        text: this.redact(text).slice(0, 1200),
        retryAfterSeconds: parseRetryAfter(res),
      };
    } catch (error) {
      const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      return {
        status: 0,
        data: null,
        text: "",
        networkError: this.redact(raw),
      };
    }
  }

  private pendingFromError(raw: RawResponse, fallbackTechnical: string): PaymentOutcome {
    return {
      status: "pending",
      message: PENDING_MESSAGE,
      technicalMessage: joinTechnical(raw.data, raw.networkError ?? fallbackTechnical),
      httpStatus: raw.status || undefined,
      retryAfterSeconds: raw.retryAfterSeconds ?? 30,
      raw: raw.data ?? undefined,
    };
  }

  private outcomeRefs(
    data: Record<string, unknown> | null,
  ): Pick<PaymentOutcome, "providerRef" | "rechargeId" | "reqId"> {
    if (!data) return {};
    const out: Pick<PaymentOutcome, "providerRef" | "rechargeId" | "reqId"> = {};
    const orderId = str(data.order_id);
    if (orderId) out.providerRef = orderId;
    const requestOrderId = str(data.request_order_id);
    if (requestOrderId) out.reqId = requestOrderId;
    const operatorId = str(data.operator_id);
    if (operatorId) out.rechargeId = operatorId;
    return out;
  }

  private outcomeFromStatus(
    data: Record<string, unknown>,
    technicalFallback: string,
    httpStatus: number,
  ): PaymentOutcome {
    const status = str(data.status).toLowerCase();
    if (status === "success") {
      return {
        status: "success",
        ...this.outcomeRefs(data),
        message: "Payment successful.",
        httpStatus,
        raw: data,
      };
    }
    if (status === "failed" || status === "failure") {
      return {
        status: "failed",
        ...this.outcomeRefs(data),
        failureReason: safeZivPeFailure(data),
        technicalMessage: joinTechnical(data, technicalFallback),
        httpStatus,
        raw: data,
      };
    }
    if (status === "pending") {
      return {
        status: "pending",
        ...this.outcomeRefs(data),
        message: PENDING_MESSAGE,
        technicalMessage: joinTechnical(data, technicalFallback),
        httpStatus,
        retryAfterSeconds: 30,
        raw: data,
      };
    }
    return {
      status: "pending",
      ...this.outcomeRefs(data),
      message: PENDING_MESSAGE,
      technicalMessage: joinTechnical(data, `${technicalFallback} unknown status ${status || "(empty)"}`),
      httpStatus,
      retryAfterSeconds: 30,
      raw: data,
    };
  }

  async fetchBill(input: BillRequest): Promise<BillDetails> {
    if (!input.billerProviderCode) {
      throw new ApiError(
        "Bill fetch is not available for this biller. Enter the amount shown in your bill.",
        422,
        "BILL_FETCH_UNSUPPORTED",
      );
    }
    const timeout = this.timeoutMs(Deno.env.get("ZIVPE_BILL_TIMEOUT_MS"), 90_000);
    const raw = await this.call(
      "bill_fetch",
      { operator_code: input.billerProviderCode, param1: input.accountRef },
      timeout,
    );

    if (raw.networkError || raw.status === 0) {
      throw new ApiError(
        "Could not reach the biller right now. Enter the amount shown in your bill.",
        502,
        "BILL_FETCH_FAILED",
      );
    }
    if (raw.status === 401 || raw.status === 403) {
      throw new ApiError(
        "Bill fetch is not available right now. Enter the amount shown in your bill.",
        422,
        "BILL_FETCH_UNSUPPORTED",
      );
    }
    if (raw.status === 429) {
      throw new ApiError("Too many bill fetches right now. Try again in a moment.", 429, "RATE_LIMITED");
    }
    if (raw.status >= 500 || !raw.data) {
      throw new ApiError(
        "The biller is unavailable right now. Enter the amount shown in your bill.",
        502,
        "BILL_FETCH_FAILED",
      );
    }
    if (asNumber(raw.data.error) !== 0) {
      const technical = joinTechnical(raw.data, `HTTP ${raw.status}`);
      const notFound = /not found|no bill|invalid|wrong|does not exist/i.test(technical);
      throw new ApiError(
        notFound
          ? "We could not find a bill for this account. Check the number or enter the amount manually."
          : "Could not fetch this bill. Enter the amount shown in your bill.",
        422,
        "BILL_FETCH_FAILED",
      );
    }

    const duePaise = toPaise(raw.data.due_amount);
    if (duePaise === null) {
      throw new ApiError(
        "The biller did not return a payable amount. Enter the amount shown in your bill.",
        422,
        "BILL_FETCH_FAILED",
      );
    }
    return {
      customer_name: str(raw.data.customer_name) || "Customer",
      bill_number: str(raw.data.bill_number),
      due_paise: duePaise,
      due_date: str(raw.data.due_date),
      bill_period: str(raw.data.bill_period),
      biller_name: input.billerName,
      extra: {
        "Account": input.accountRef,
        "Bill type": input.categoryName,
      },
    };
  }

  async pay(input: PaymentRequest): Promise<PaymentOutcome> {
    const isRecharge = RECHARGE_CATEGORIES.has(input.categoryId);
    const providerCode = isRecharge ? input.operatorProviderCode : input.billerProviderCode;
    if (!providerCode) {
      return {
        status: "failed",
        failureReason: "This service is not enabled for live payments yet.",
        technicalMessage: `missing ZivPe ${isRecharge ? "operator" : "biller"} code for ${isRecharge ? (input.operatorCode ?? "(none)") : (input.billerCode ?? "(none)")}`,
      };
    }

    const endpoint = isRecharge ? "recharges" : "bill_pay";
    const params: Record<string, string> = isRecharge
      ? {
        provider_id: providerCode,
        number: input.accountRef,
        amount: rupeesString(input.amountPaise),
        api_order_id: input.orderNo,
      }
      : {
        operator_code: providerCode,
        param1: input.accountRef,
        amount: rupeesString(input.amountPaise),
        api_order_id: input.orderNo,
      };
    if (!isRecharge) {
      if (input.customerName) params.customer_name = input.customerName;
      if (input.customerMobile) params.customer_mobile = input.customerMobile;
    }

    const timeout = this.timeoutMs(
      Deno.env.get("ZIVPE_TIMEOUT_MS"),
      isRecharge ? 30_000 : 90_000,
    );
    const raw = await this.call(endpoint, params, timeout);

    if (raw.networkError || raw.status === 0) {
      return this.pendingFromError(raw, "ZivPe request timed out before a response was received");
    }

    if (raw.status === 401 || raw.status === 403) {
      return {
        status: "failed",
        failureReason: SERVICE_UNAVAILABLE,
        technicalMessage: `HTTP ${raw.status}${isServiceUnavailable(raw) ? " SERVICE_NOT_ALLOWED" : ""}: ${joinTechnical(raw.data, raw.text)}`,
        httpStatus: raw.status,
        raw: raw.data ?? undefined,
      };
    }
    if (raw.status === 402) {
      return {
        status: "failed",
        failureReason: SERVICE_UNAVAILABLE,
        technicalMessage: `HTTP 402 ZivPe wallet balance: ${joinTechnical(raw.data, raw.text)}`,
        httpStatus: 402,
        raw: raw.data ?? undefined,
      };
    }
    if (raw.status === 429) {
      return {
        status: "failed",
        failureReason: "Too many payment attempts right now. Please try again in a moment.",
        technicalMessage: joinTechnical(raw.data, `HTTP 429${raw.text ? `: ${raw.text}` : ""}`),
        httpStatus: 429,
        retryAfterSeconds: raw.retryAfterSeconds ?? 90,
        raw: raw.data ?? undefined,
      };
    }
    if (raw.status === 409) {
      const technical = joinTechnical(raw.data, raw.text);
      const checked = await this.checkStatus(input.orderNo);
      if (checked.status === "success" || checked.status === "failed") {
        return { ...checked, raw: checked.raw ?? raw.data ?? undefined };
      }
      return {
        status: "pending",
        message: PENDING_MESSAGE,
        technicalMessage: `HTTP 409 duplicate/ambiguous: ${technical}${checked.technicalMessage ? ` · status: ${checked.technicalMessage}` : ""}`,
        httpStatus: 409,
        retryAfterSeconds: 30,
        raw: raw.data ?? undefined,
      };
    }
    if (raw.status >= 400 && raw.status < 500) {
      // Any remaining 4xx is a definitive refusal: ZivPe rejected the request
      // before creating an order, so the customer can be refunded safely.
      const technical = joinTechnical(raw.data, `HTTP ${raw.status}${raw.text ? `: ${raw.text}` : ""}`);
      return {
        status: "failed",
        failureReason: safeZivPeFailure(raw.data),
        technicalMessage: technical,
        httpStatus: raw.status,
        raw: raw.data ?? undefined,
      };
    }
    if (raw.status >= 500 || !raw.data) {
      return this.pendingFromError(raw, `HTTP ${raw.status} invalid response`);
    }

    const errorFlag = asNumber(raw.data.error);
    if (errorFlag === 0) {
      return this.outcomeFromStatus(raw.data, `HTTP ${raw.status}`, raw.status);
    }

    const technical = joinTechnical(raw.data, `HTTP ${raw.status}`);
    if (isEnabledErrorText(technical)) {
      const checked = await this.checkStatus(input.orderNo);
      if (checked.status === "success" || checked.status === "failed") {
        return { ...checked, raw: checked.raw ?? raw.data ?? undefined };
      }
      return {
        status: "pending",
        message: PENDING_MESSAGE,
        technicalMessage: `duplicate/ambiguous api_order_id: ${technical}${checked.technicalMessage ? ` · status: ${checked.technicalMessage}` : ""}`,
        httpStatus: raw.status,
        retryAfterSeconds: 30,
        raw: raw.data ?? undefined,
      };
    }

    // error=1 without an order_id: ZivPe refused the request and nothing was
    // charged, so refund the customer wallet by recording a final failure.
    return {
      status: "failed",
      ...this.outcomeRefs(raw.data),
      failureReason: safeZivPeFailure(raw.data),
      technicalMessage: technical,
      httpStatus: raw.status,
      raw: raw.data ?? undefined,
    };
  }

  async checkStatus(providerOrderId: string): Promise<PaymentOutcome> {
    const raw = await this.call(
      "check_status",
      { api_order_id: providerOrderId },
      15_000,
    );

    if (raw.networkError || raw.status === 0) {
      return this.pendingFromError(raw, "ZivPe status check failed before a response was received");
    }
    if (!raw.data) {
      return this.pendingFromError(raw, `HTTP ${raw.status} invalid status response`);
    }
    if (raw.status === 429) {
      return {
        status: "pending",
        message: PENDING_MESSAGE,
        technicalMessage: joinTechnical(raw.data, "check_status HTTP 429"),
        httpStatus: 429,
        retryAfterSeconds: raw.retryAfterSeconds ?? 30,
        raw: raw.data,
      };
    }
    const errorFlag = asNumber(raw.data.error);
    if (raw.status === 200 && errorFlag === 0) {
      return this.outcomeFromStatus(raw.data, "check_status HTTP 200", 200);
    }

    // Any error while asking for status keeps the order pending. Never fail or
    // refund based on an inconclusive status lookup.
    return {
      status: "pending",
      ...this.outcomeRefs(raw.data),
      message: PENDING_MESSAGE,
      technicalMessage: joinTechnical(raw.data, `check_status HTTP ${raw.status}`),
      httpStatus: raw.status,
      retryAfterSeconds: raw.retryAfterSeconds ??
        (raw.status === 401 || raw.status === 403 ? 300 : 30),
      raw: raw.data,
    };
  }

  async checkBalance(): Promise<ZivPeBalanceResult> {
    const raw = await this.call("check_balance", {}, 15_000);

    if (raw.networkError || raw.status === 0) {
      throw new ApiError("Could not reach ZivPe for the balance check. Try again.", 502, "PROVIDER_UNREACHABLE");
    }
    if (raw.status === 401) {
      throw new ApiError("ZivPe rejected the API token. Update ZIVPE_API_TOKEN in Supabase secrets.", 502, "PROVIDER_AUTH");
    }
    if (raw.status === 403) {
      throw new ApiError(
        "ZivPe refused this server IP (403). Add the edge egress IP or the static IP in ZivPe API Service settings.",
        403,
        "PROVIDER_FORBIDDEN",
      );
    }
    if (raw.status === 429) {
      const wait = raw.retryAfterSeconds ?? 60;
      throw new ApiError(`ZivPe rate limit reached. Try again in ${wait} seconds.`, 429, "PROVIDER_RATE_LIMITED");
    }
    if (raw.status >= 500 || !raw.data) {
      throw new ApiError("ZivPe is unavailable right now. Try again shortly.", 502, "PROVIDER_UNAVAILABLE");
    }
    if (asNumber(raw.data.error) !== 0) {
      throw new ApiError(joinTechnical(raw.data, "Balance check failed."), 400, "BALANCE_CHECK_FAILED");
    }
    const balance = asNumber(raw.data.wallet_balance);
    if (balance === undefined) {
      throw new ApiError("ZivPe did not return a wallet balance.", 502, "PROVIDER_UNAVAILABLE");
    }
    return {
      status: "success",
      wallet_balance: balance,
      message: str(raw.data.error_msg) || undefined,
    };
  }
}
