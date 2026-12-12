// Shared HTTP helpers for RechargePay edge functions.
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-idempotency-key",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "BAD_REQUEST") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

export function fail(message: string, status = 400, code = "BAD_REQUEST") {
  return json({ ok: false, error: message, code }, status);
}

export function preflight(req: Request) {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  return null;
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const body = await req.json();
    if (body === null || typeof body !== "object") throw new Error("object expected");
    return body as T;
  } catch {
    throw new ApiError("Send a JSON request body.", 400, "INVALID_JSON");
  }
}

export function requiredString(value: unknown, name: string, min = 1, max = 256): string {
  if (typeof value !== "string") throw new ApiError(`${name} is required.`, 400, "VALIDATION");
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new ApiError(`${name} must be between ${min} and ${max} characters.`, 400, "VALIDATION");
  }
  return trimmed;
}

export function toPaise(value: unknown): number {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
    throw new ApiError("Amount must be a positive integer in paise.", 400, "INVALID_AMOUNT");
  }
  return n;
}

export function rupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
