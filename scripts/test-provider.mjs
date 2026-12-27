#!/usr/bin/env node
// Fast Node checks for the Robotik adapter's customer-safe failure handling.
// Run `pnpm test:provider` (Node 22.6+ strips the TypeScript types natively).
import assert from "node:assert/strict";
import {
  OPERATOR_UNAVAILABLE_FAILURE,
  RobotikProvider,
  safeFailureReason,
} from "../supabase/functions/_shared/robotik.ts";
import { ZivPeProvider, safeZivPeFailure } from "../supabase/functions/_shared/zivpe.ts";
import {
  getProvider,
  getProviderForOrder,
  isRobotikRoute,
  routedProviderName,
} from "../supabase/functions/_shared/provider.ts";

const JIO_PLAN_MESSAGE =
  "No active MyJio plan. Buy or renew this operator plan to use its API. No operator API call was made.";

let passed = 0;
function test(name, fn) {
  try {
    const result = fn();
    if (result instanceof Promise) {
      throw new Error("use awaitTest for async checks");
    }
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name} — ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name} — ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

test("safeFailureReason hides a Robotik MyJio/operator plan outage", () => {
  assert.equal(safeFailureReason({ status: "failure", message: JIO_PLAN_MESSAGE }), OPERATOR_UNAVAILABLE_FAILURE);
  assert.equal(
    safeFailureReason({ detail: JIO_PLAN_MESSAGE }),
    OPERATOR_UNAVAILABLE_FAILURE,
  );
  assert.doesNotMatch(OPERATOR_UNAVAILABLE_FAILURE, /myjio|operator plan|lapu|api/i);
});

test("safeFailureReason keeps a safe customer-facing provider reason", () => {
  assert.equal(
    safeFailureReason({ status: "failure", message: "The mobile number is invalid." }),
    "The mobile number is invalid.",
  );
});

test("safeFailureReason still filters sensitive provider diagnostics", () => {
  assert.equal(safeFailureReason({ message: "LAPU session expired" }), undefined);
  assert.equal(safeFailureReason({ message: "Upstream gateway timeout" }), undefined);
  assert.equal(safeFailureReason(null), undefined);
});

const ZIVPE_TOKEN = "zivpe-test-token-1234567890abcdef";
const env = {
  ROBOTIK_API_TOKEN: "test-token-value",
  ROBOTIK_BASE_URL: "https://robotik.test",
  ZIVPE_API_TOKEN: ZIVPE_TOKEN,
  ZIVPE_BASE_URL: "https://zivpe.test/api/api_service/",
};
const originalFetch = globalThis.fetch;
const originalDeno = globalThis.Deno;
globalThis.Deno = {
  env: {
    get(key) {
      return env[key];
    },
  },
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

try {
  await testAsync("pay() maps a Jio plan failure to safe copy and keeps technical detail", async () => {
    let seenUrl = "";
    let seenBody = "";
    globalThis.fetch = async (url, init = {}) => {
      seenUrl = String(url);
      seenBody = String(init.body ?? "");
      return new Response(
        JSON.stringify({ status: "failure", message: JIO_PLAN_MESSAGE }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const provider = new RobotikProvider();
    const outcome = await provider.pay({
      categoryId: "mobile",
      categoryName: "Mobile",
      operatorCode: "jio",
      operatorProviderCode: "16",
      lapuId: "lapu-12",
      accountRef: "93332309632",
      amountPaise: 1000,
      orderNo: "11",
    });

    assert.equal(new URL(seenUrl).pathname, "/api/recharge");
    assert.match(seenBody, /(?:^|&)operator_id=16(?:&|$)/);
    assert.match(seenBody, /(?:^|&)lapu_id=lapu-12(?:&|$)/);
    assert.equal(outcome.status, "failed");
    assert.equal(outcome.failureReason, OPERATOR_UNAVAILABLE_FAILURE);
    assert.match(outcome.technicalMessage ?? "", /No active MyJio plan/);
    assert.doesNotMatch(outcome.failureReason ?? "", /myjio|operator plan|api/i);
  });

  await testAsync("checkStatus() maps the same plan failure to safe copy", async () => {
    let seenUrl = "";
    globalThis.fetch = async (url) => {
      seenUrl = String(url);
      return new Response(
        JSON.stringify({ status: "failure", remark: JIO_PLAN_MESSAGE }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const provider = new RobotikProvider();
    const outcome = await provider.checkStatus("11");

    assert.equal(new URL(seenUrl).pathname, "/api/status_check");
    assert.equal(outcome.status, "failed");
    assert.equal(outcome.failureReason, OPERATOR_UNAVAILABLE_FAILURE);
    assert.match(outcome.technicalMessage ?? "", /No active MyJio plan/);
  });

  await testAsync("pay() never leaks the Robotik API token in technical text", async () => {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          status: "failure",
          message: "Invalid api_token=test-token-value supplied",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const provider = new RobotikProvider();
    const outcome = await provider.pay({
      categoryId: "mobile",
      categoryName: "Mobile",
      operatorCode: "jio",
      operatorProviderCode: "16",
      accountRef: "93332309632",
      amountPaise: 1000,
      orderNo: "12",
    });

    const serialized = JSON.stringify(outcome);
    assert.doesNotMatch(serialized, /test-token-value/);
    assert.equal(outcome.status, "failed");
  });

  await testAsync("routing sends Airtel, Vi and Jio mobile to Robotik and everything else to ZivPe", async () => {
    assert.equal(isRobotikRoute("mobile", "jio"), true);
    assert.equal(isRobotikRoute("mobile", "vi"), true);
    assert.equal(isRobotikRoute("mobile", "airtel"), true);
    assert.equal(isRobotikRoute("dth", "jio"), false);
    assert.equal(routedProviderName("live", { categoryId: "mobile", operatorCode: "jio" }), "robotik");
    assert.equal(routedProviderName("live", { categoryId: "mobile", operatorCode: "vi" }), "robotik");
    assert.equal(routedProviderName("live", { categoryId: "mobile", operatorCode: "airtel" }), "robotik");
    assert.equal(routedProviderName("live", { categoryId: "mobile", operatorCode: "bsnl" }), "zivpe");
    assert.equal(routedProviderName("live", { categoryId: "dth", operatorCode: "tata_play" }), "zivpe");
    assert.equal(routedProviderName("live", { categoryId: "electricity" }), "zivpe");
    assert.equal(routedProviderName("demo", { categoryId: "mobile", operatorCode: "jio" }), "demo");
    assert.equal(getProvider("live", { categoryId: "mobile", operatorCode: "jio" }).name, "robotik");
    assert.equal(getProvider("live", { categoryId: "mobile", operatorCode: "vi" }).name, "robotik");
    assert.equal(getProvider("live", { categoryId: "mobile", operatorCode: "airtel" }).name, "robotik");
    assert.equal(getProvider("live", { categoryId: "mobile", operatorCode: "airtel" }).name, "zivpe");
    assert.equal(getProvider("live", { categoryId: "electricity" }).name, "zivpe");
    assert.equal(getProviderForOrder("zivpe")?.name, "zivpe");
    assert.equal(getProviderForOrder("robotik")?.name, "robotik");
  });

  test("ZivPe enables only the seven services currently active on the token", () => {
    const provider = new ZivPeProvider();
    for (const id of ["mobile", "dth", "datacard", "broadband", "postpaid", "electricity", "loan"]) {
      assert.equal(provider.supportsCategory(id), true, id);
    }
    for (const id of ["fastag", "credit_card", "water", "insurance"]) {
      assert.equal(provider.supportsCategory(id), false, id);
    }
  });

  test("safeZivPeFailure hides raw diagnostics and maps bad inputs to safe copy", () => {
    assert.match(safeZivPeFailure({ error_msg: "Invalid mobile number" }), /check the mobile number/i);
    assert.doesNotMatch(safeZivPeFailure({ error_msg: "Insufficient wallet balance for token abc" }), /insufficient|token abc/i);
    assert.doesNotMatch(safeZivPeFailure({ error_msg: "SERVICE_NOT_ALLOWED for this partner" }), /service_not_allowed|partner/i);
  });

  await testAsync("ZivPe pay() posts JSON with rupee amount, token outside the URL and Success mapped", async () => {
    let seenUrl = "";
    let seenInit = {};
    globalThis.fetch = async (url, init = {}) => {
      seenUrl = String(url);
      seenInit = init;
      return jsonResponse({
        error: 0,
        status: "Success",
        order_id: "ZV-1001",
        request_order_id: "42",
        operator_id: "2",
        remark: "",
        commission: 5,
      });
    };

    const provider = new ZivPeProvider();
    const outcome = await provider.pay({
      categoryId: "mobile",
      categoryName: "Mobile",
      operatorCode: "airtel",
      operatorProviderCode: "2",
      accountRef: "9000000042",
      amountPaise: 19900,
      orderNo: "42",
      orderId: "uuid-42",
    });

    const url = new URL(seenUrl);
    assert.equal(url.origin + url.pathname, "https://zivpe.test/api/api_service/recharges");
    assert.equal(url.search, "");
    assert.equal(seenInit.method, "POST");
    assert.match(String(seenInit.headers["Content-Type"]), /application\/json/);
    const body = JSON.parse(String(seenInit.body));
    assert.equal(body.token, ZIVPE_TOKEN);
    assert.equal(body.provider_id, "2");
    assert.equal(body.number, "9000000042");
    assert.equal(body.amount, "199");
    assert.equal(body.api_order_id, "42");
    assert.equal(outcome.status, "success");
    assert.equal(outcome.providerRef, "ZV-1001");
    assert.equal(outcome.reqId, "42");
    assert.equal(outcome.rechargeId, "2");
  });

  await testAsync("ZivPe pay() maps bill_pay fields and customer name", async () => {
    let seenUrl = "";
    let seenBody = {};
    globalThis.fetch = async (url, init = {}) => {
      seenUrl = String(url);
      seenBody = JSON.parse(String(init.body));
      return jsonResponse({ error: 0, status: "Pending", order_id: "ZV-2002", request_order_id: "43" });
    };

    const provider = new ZivPeProvider();
    const outcome = await provider.pay({
      categoryId: "electricity",
      categoryName: "Electricity",
      billerCode: "elec_bses_rajdhani",
      billerProviderCode: "510",
      accountRef: "123456789",
      amountPaise: 84200,
      orderNo: "43",
      customerName: "RAHUL DAS",
      customerMobile: "9000000001",
    });

    assert.equal(new URL(seenUrl).pathname, "/api/api_service/bill_pay");
    assert.equal(seenBody.operator_code, "510");
    assert.equal(seenBody.param1, "123456789");
    assert.equal(seenBody.amount, "842");
    assert.equal(seenBody.api_order_id, "43");
    assert.equal(seenBody.customer_name, "RAHUL DAS");
    assert.equal(seenBody.customer_mobile, "9000000001");
    assert.equal(seenBody.provider_id, undefined);
    assert.equal(outcome.status, "pending");
    assert.equal(outcome.retryAfterSeconds, 30);
  });

  await testAsync("ZivPe pay() treats 5xx as pending and never leaks the token", async () => {
    globalThis.fetch = async () =>
      new Response(`gateway timeout token=${ZIVPE_TOKEN}`, { status: 504 });

    const provider = new ZivPeProvider();
    const outcome = await provider.pay({
      categoryId: "mobile",
      categoryName: "Mobile",
      operatorCode: "airtel",
      operatorProviderCode: "2",
      accountRef: "9000000042",
      amountPaise: 10000,
      orderNo: "44",
    });

    assert.equal(outcome.status, "pending");
    assert.equal(outcome.retryAfterSeconds, 30);
    assert.doesNotMatch(JSON.stringify(outcome), new RegExp(ZIVPE_TOKEN));
    assert.doesNotMatch(JSON.stringify(outcome), /gateway timeout/);
  });

  await testAsync("ZivPe pay() refunds only on error=1 refusals with safe copy", async () => {
    globalThis.fetch = async () =>
      jsonResponse({ error: 1, error_msg: "Invalid mobile number" });

    const provider = new ZivPeProvider();
    const outcome = await provider.pay({
      categoryId: "mobile",
      categoryName: "Mobile",
      operatorCode: "airtel",
      operatorProviderCode: "2",
      accountRef: "123",
      amountPaise: 10000,
      orderNo: "45",
    });

    assert.equal(outcome.status, "failed");
    assert.match(outcome.failureReason ?? "", /check the mobile number/i);
    assert.match(outcome.technicalMessage ?? "", /Invalid mobile number/);
  });

  await testAsync("ZivPe pay() checks status instead of failing on duplicate api_order_id", async () => {
    const seen = [];
    globalThis.fetch = async (url) => {
      seen.push(new URL(String(url)).pathname);
      if (String(url).endsWith("/recharges")) {
        return jsonResponse({ error: 1, error_msg: "api_order_id already used" });
      }
      return jsonResponse({
        error: 0,
        status: "Success",
        order_id: "ZV-3003",
        request_order_id: "46",
        amount: 10,
        total_amount: 10,
      });
    };

    const provider = new ZivPeProvider();
    const outcome = await provider.pay({
      categoryId: "mobile",
      categoryName: "Mobile",
      operatorCode: "bsnl",
      operatorProviderCode: "7",
      accountRef: "9000000046",
      amountPaise: 1000,
      orderNo: "46",
    });

    assert.deepEqual(seen, ["/api/api_service/recharges", "/api/api_service/check_status"]);
    assert.equal(outcome.status, "success");
    assert.equal(outcome.providerRef, "ZV-3003");
  });

  await testAsync("ZivPe bill_fetch uses operator_code + param1 and returns rupees in paise", async () => {
    let seenUrl = "";
    let seenBody = {};
    globalThis.fetch = async (url, init = {}) => {
      seenUrl = String(url);
      seenBody = JSON.parse(String(init.body));
      return jsonResponse({
        error: 0,
        error_msg: "Successfully",
        customer_name: "RAHUL DAS",
        due_amount: 842,
        due_date: "2026-12-05",
        bill_number: "1234567",
      });
    };

    const provider = new ZivPeProvider();
    const bill = await provider.fetchBill({
      categoryId: "electricity",
      categoryName: "Electricity",
      billerCode: "elec_bses_rajdhani",
      billerName: "BSES Rajdhani",
      billerProviderCode: "510",
      accountRef: "123456789",
    });

    assert.equal(new URL(seenUrl).pathname, "/api/api_service/bill_fetch");
    assert.equal(seenBody.operator_code, "510");
    assert.equal(seenBody.param1, "123456789");
    assert.equal(bill.customer_name, "RAHUL DAS");
    assert.equal(bill.due_paise, 84200);
    assert.equal(bill.due_date, "2026-12-05");
    assert.equal(bill.bill_number, "1234567");
  });

  await testAsync("ZivPe checkStatus keeps Pending pending and settles Success", async () => {
    let seenBody = {};
    let response = { error: 0, status: "Pending", order_id: "ZV-4004", request_order_id: "47", remark: "" };
    globalThis.fetch = async (_url, init = {}) => {
      seenBody = JSON.parse(String(init.body));
      return jsonResponse(response);
    };

    const provider = new ZivPeProvider();
    const pending = await provider.checkStatus("47");
    assert.equal(seenBody.api_order_id, "47");
    assert.equal(pending.status, "pending");
    assert.equal(pending.retryAfterSeconds, 30);

    response = {
      error: 0,
      status: "Success",
      order_id: "ZV-4004",
      request_order_id: "47",
      amount: 10,
      total_amount: 10,
    };
    const done = await provider.checkStatus("47");
    assert.equal(done.status, "success");
    assert.equal(done.providerRef, "ZV-4004");
  });

  await testAsync("ZivPe checkBalance returns wallet_balance and sends static IP when configured", async () => {
    let seenInit = {};
    globalThis.fetch = async (_url, init = {}) => {
      seenInit = init;
      return jsonResponse({ error: 0, error_msg: "Successfully", wallet_balance: 100.55 });
    };

    env.ZIVPE_STATIC_IP = "100.112.114.17";
    try {
      const provider = new ZivPeProvider();
      const result = await provider.checkBalance();
      assert.equal(result.wallet_balance, 100.55);
      assert.equal(seenInit.headers["X-Static-IP"], "100.112.114.17");
      assert.equal(JSON.parse(String(seenInit.body)).static_ip, "100.112.114.17");
    } finally {
      delete env.ZIVPE_STATIC_IP;
    }
  });
} finally {
  globalThis.fetch = originalFetch;
  if (originalDeno === undefined) delete globalThis.Deno;
  else globalThis.Deno = originalDeno;
}

if (process.exitCode) {
  console.error(`\n${passed} checks passed, but some failed.`);
} else {
  console.log(`\nAll ${passed} provider checks passed.`);
}
