import { ApiError } from "./http.ts";

export type BillRequest = {
  categoryId: string;
  categoryName: string;
  billerCode: string;
  billerName: string;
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
  accountRef: string;
  amountPaise: number;
  orderNo: string;
};

export type PaymentResult = {
  success: boolean;
  providerRef: string;
  failureReason?: string;
  raw?: Record<string, unknown>;
};

export interface BillerProvider {
  readonly name: string;
  fetchBill(input: BillRequest): Promise<BillDetails>;
  pay(input: PaymentRequest): Promise<PaymentResult>;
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

/** Deterministic provider used until a real BBPS/aggregator is plugged in. */
class DemoProvider implements BillerProvider {
  readonly name = "demo";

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

  async pay(input: PaymentRequest): Promise<PaymentResult> {
    await new Promise((r) => setTimeout(r, 700));
    const failSuffix = Deno.env.get("DEMO_FAIL_ACCOUNT_SUFFIX") ?? "0000";
    const forced = Deno.env.get("DEMO_FORCE_FAIL") === "1";
    if (forced || (failSuffix && input.accountRef.endsWith(failSuffix))) {
      return {
        success: false,
        providerRef: `DMFAIL${Date.now().toString(36).toUpperCase()}`,
        failureReason: "The biller declined this transaction (demo failure rule).",
      };
    }
    return {
      success: true,
      providerRef: `DM${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      raw: { mode: "demo", order_no: input.orderNo },
    };
  }
}

/**
 * Placeholder adapter for a real BBPS / recharge aggregator.
 * Set BBPS_BASE_URL + BBPS_API_KEY to activate. It expects a small JSON API:
 *   POST /fetch-bill { biller_code, account_ref }
 *   POST /pay       { biller_code|operator_code, account_ref, amount_paise, order_no }
 * Replace the request/response mapping with your provider's documented API.
 */
class LiveProvider implements BillerProvider {
  readonly name = "live";
  private base = Deno.env.get("BBPS_BASE_URL") ?? "";
  private key = Deno.env.get("BBPS_API_KEY") ?? "";

  private async call(path: string, body: Record<string, unknown>) {
    if (!this.base || !this.key) {
      throw new ApiError(
        "Live biller provider is not configured. Set BBPS_BASE_URL and BBPS_API_KEY, or switch provider_mode to demo.",
        503,
        "PROVIDER_NOT_CONFIGURED",
      );
    }
    const res = await fetch(`${this.base.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ApiError("The biller provider returned an invalid response.", 502, "PROVIDER_BAD_RESPONSE");
    }
    if (!res.ok) {
      console.error("provider error", res.status, text);
      throw new ApiError(
        String(parsed.message ?? "The biller provider is unavailable right now."),
        502,
        "PROVIDER_ERROR",
      );
    }
    return parsed;
  }

  async fetchBill(input: BillRequest): Promise<BillDetails> {
    const data = await this.call("/fetch-bill", {
      biller_code: input.billerCode,
      account_ref: input.accountRef,
    });
    const due = Number(data.due_paise);
    if (!data.success || !Number.isInteger(due) || due <= 0) {
      throw new ApiError(String(data.message ?? "Could not fetch this bill."), 422, "BILL_FETCH_FAILED");
    }
    return {
      customer_name: String(data.customer_name ?? ""),
      bill_number: String(data.bill_number ?? input.accountRef),
      due_paise: due,
      due_date: String(data.due_date ?? ""),
      bill_period: String(data.bill_period ?? ""),
      biller_name: input.billerName,
      extra: (data.extra as Record<string, string>) ?? {},
    };
  }

  async pay(input: PaymentRequest): Promise<PaymentResult> {
    const data = await this.call("/pay", {
      biller_code: input.billerCode ?? input.operatorCode,
      account_ref: input.accountRef,
      amount_paise: input.amountPaise,
      order_no: input.orderNo,
    });
    return {
      success: Boolean(data.success),
      providerRef: String(data.provider_ref ?? ""),
      failureReason: data.message ? String(data.message) : undefined,
      raw: data,
    };
  }
}

export function getProvider(mode: string): BillerProvider {
  return mode === "live" ? new LiveProvider() : new DemoProvider();
}
