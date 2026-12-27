import { ApiError } from "./http.ts";
import { RobotikProvider } from "./robotik.ts";
import { ZivPeProvider } from "./zivpe.ts";

export type BillRequest = {
  categoryId: string;
  categoryName: string;
  billerCode: string;
  billerName: string;
  billerProviderCode?: string;
  accountRef: string;
};

export type BillDetails = {
  customer_name: string;
  bill_number: string;
  due_paise: number;
  due_date: string;
  bill_period: string;
  biller_name: string;
  extra: Record<string, string>;
};

export type PaymentRequest = {
  categoryId: string;
  categoryName: string;
  billerCode?: string;
  operatorCode?: string;
  operatorProviderCode?: string;
  /** Optional Robotik LAPU selected in the admin catalogue. */
  lapuId?: string;
  billerProviderCode?: string;
  customerName?: string;
  customerMobile?: string;
  accountRef: string;
  /** Full recharge / bill value in paise (before any coupon discount). */
  amountPaise: number;
  orderNo: string;
  orderId?: string;
};

export type ProviderOutcomeStatus = "success" | "failed" | "pending";

export type PaymentOutcome = {
  status: ProviderOutcomeStatus;
  /** Provider / operator transaction reference (Robotik txid). */
  providerRef?: string;
  /** Customer-safe failure copy. Only set when status is failed. */
  failureReason?: string;
  /** Customer-safe pending copy. */
  message?: string;
  /** Internal explanation for audit logs. Never send to the app. */
  technicalMessage?: string;
  rechargeId?: string;
  reqId?: string;
  httpStatus?: number;
  retryAfterSeconds?: number;
  raw?: Record<string, unknown>;
};

export interface BillerProvider {
  readonly name: string;
  readonly supportsBillFetch: boolean;
  isConfigured(): boolean;
  supportsCategory(categoryId: string): boolean;
  fetchBill(input: BillRequest): Promise<BillDetails>;
  pay(input: PaymentRequest): Promise<PaymentOutcome>;
  /** Used for orders whose result was uncertain (pending). */
  checkStatus?(providerOrderId: string): Promise<PaymentOutcome>;
}

function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const NAMES = [
  "Aarav Sharma", "Ishita Patel", "Rohan Mehta", "Ananya Nair", "Vikram Singh",
  "Sneha Iyer", "Karan Gupta", "Priya Das", "Aditya Rao", "Meera Joshi",
];

/** Deterministic provider used for demos and automated tests. */
class DemoProvider implements BillerProvider {
  readonly name = "demo";
  readonly supportsBillFetch = true;

  isConfigured(): boolean {
    return true;
  }

  supportsCategory(): boolean {
    return true;
  }

  async fetchBill(input: BillRequest): Promise<BillDetails> {
    await new Promise((r) => setTimeout(r, 450));
    const seed = hash(`${input.billerCode}:${input.accountRef}`);
    const due = 15000 + (seed % 2800) * 100;
    const dueDate = new Date(Date.now() + 7 * 86400000);
    return {
      customer_name: NAMES[seed % NAMES.length],
      bill_number: `${input.billerCode.toUpperCase().slice(0, 6)}${String(seed).slice(-8)}`,
      due_paise: due,
      due_date: dueDate.toISOString().slice(0, 10),
      bill_period: new Date().toLocaleString("en-IN", { month: "short", year: "numeric" }),
      biller_name: input.billerName,
      extra: {
        "Mobile / account": input.accountRef,
        "Bill type": input.categoryName,
      },
    };
  }

  async pay(input: PaymentRequest): Promise<PaymentOutcome> {
    await new Promise((r) => setTimeout(r, 700));
    const failSuffix = Deno.env.get("DEMO_FAIL_ACCOUNT_SUFFIX") ?? "0000";
    const forced = Deno.env.get("DEMO_FORCE_FAIL") === "1";
    if (forced || (failSuffix && input.accountRef.endsWith(failSuffix))) {
      return {
        status: "failed",
        providerRef: `DMFAIL${Date.now().toString(36).toUpperCase()}`,
        failureReason: "The biller declined this transaction (demo failure rule).",
        raw: { mode: "demo", order_no: input.orderNo },
      };
    }
    return {
      status: "success",
      providerRef: `DM${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      raw: { mode: "demo", order_no: input.orderNo },
    };
  }
}

export type ProviderContext = {
  categoryId?: string | null;
  operatorCode?: string | null;
};

export type RoutedProviderName = "demo" | "robotik" | "zivpe";

/**
 * Robotik/LAPU handles Airtel, Vi and Jio mobile prepaid recharge. Other live
 * recharge and bill services go through ZivPe.
 */
export function isRobotikRoute(categoryId: string, operatorCode?: string | null): boolean {
  if ((categoryId ?? "").toLowerCase() !== "mobile") return false;
  const operator = (operatorCode ?? "").trim().toLowerCase();
  return operator === "airtel" || operator === "jio" || operator === "vi";
}

export function routedProviderName(mode: string, ctx?: ProviderContext): RoutedProviderName {
  if (mode !== "live") return "demo";
  if (isRobotikRoute(ctx?.categoryId ?? "", ctx?.operatorCode)) return "robotik";
  return "zivpe";
}

export function getProvider(mode: string, ctx?: ProviderContext): BillerProvider {
  const name = routedProviderName(mode, ctx);
  if (name === "robotik") return new RobotikProvider();
  if (name === "zivpe") return new ZivPeProvider();
  return new DemoProvider();
}

/** Picks the adapter recorded on an order so pending orders can settle even
 * after admin switches provider_mode. */
export function getProviderForOrder(providerName: string): BillerProvider | null {
  const name = (providerName ?? "").toLowerCase();
  if (name === "robotik") return new RobotikProvider();
  if (name === "zivpe") return new ZivPeProvider();
  if (name === "demo") return new DemoProvider();
  return null;
}

export class ProviderNotSupportedError extends ApiError {
  constructor(message = "This service is not available in live mode yet.") {
    super(message, 422, "SERVICE_UNAVAILABLE");
  }
}
