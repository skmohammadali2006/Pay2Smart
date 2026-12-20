#!/usr/bin/env node
// Fast Node checks for the Robotik adapter's customer-safe failure handling.
// Run `pnpm test:provider` (Node 22.6+ strips the TypeScript types natively).
import assert from "node:assert/strict";
import {
  OPERATOR_UNAVAILABLE_FAILURE,
  RobotikProvider,
  safeFailureReason,
} from "../supabase/functions/_shared/robotik.ts";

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

const originalFetch = globalThis.fetch;
const originalDeno = globalThis.Deno;
globalThis.Deno = {
  env: {
    get(key) {
      if (key === "ROBOTIK_API_TOKEN") return "test-token-value";
      if (key === "ROBOTIK_BASE_URL") return "https://robotik.test";
      return undefined;
    },
  },
};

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
      accountRef: "93332309632",
      amountPaise: 1000,
      orderNo: "11",
    });

    assert.equal(new URL(seenUrl).pathname, "/api/recharge");
    assert.match(seenBody, /(?:^|&)operator_id=16(?:&|$)/);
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
} finally {
  globalThis.fetch = originalFetch;
  if (originalDeno === undefined) delete globalThis.Deno;
  else globalThis.Deno = originalDeno;
}

if (process.exitCode) {
  console.error(`\n${passed} checks passed, but some failed.`);
} else {
  console.log(`\nAll ${passed} Robotik provider checks passed.`);
}
