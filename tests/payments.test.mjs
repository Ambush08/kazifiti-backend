import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import axios, { AxiosError } from "axios";
import express from "express";
import jwt from "jsonwebtoken";

const provider = "https://mpesa.example.test";
const jwtSecret = "fixture-secret-for-local-payment-tests";
Object.assign(process.env, {
  NODE_ENV: "production", // Keep the logger synchronous; no pretty-print worker.
  LOG_LEVEL: "silent",
  APP_URL: "https://api.example.test",
  CLIENT_URL: "https://client.example.test",
  DATABASE_URL: "postgres://unused:unused@localhost:1/unused",
  FROM: "tests@example.test",
  JWT_ACCESS_SECRET: jwtSecret,
  JWT_REFRESH_SECRET: jwtSecret,
  JWT_EMAIL_VERIFY_SECRET: jwtSecret,
  CONSUMER_KEY: "test-key",
  CONSUMER_SECRET: "test-secret",
  MPESA_PASSKEY: "test-passkey",
  BUSINESS_SHORTCODE: "174379",
  RESEND_API_KEY: "unused",
  CLOUDINARY_API_KEY: "unused",
  CLOUDINARY_API_SECRET: "unused",
  MPESA_OAUTH_URL: provider + "/oauth",
  MPESA_STK_PUSH_URL: provider + "/push",
  MPESA_CALLBACKURL: "https://api.example.test/api/v1/payments/callback",
  MPESA_QUERY_URL: provider + "/query",
});

const { default: db } = await import("../src/db/index.ts");
const { default: router } = await import("../src/routes/payments.routes.ts");
const { errorHandler } = await import("../src/middlewares/errorHandler.ts");
const { default: getAccessToken } = await import("../src/middlewares/accessToken.ts");
const { default: getTimestamp } = await import("../src/utils/timeStamp.ts");
const { default: paymentSchema } = await import("../src/validators/payments/paymentSchema.ts");
const { createPlansService } = await import("../src/services/plans/plans.service.ts");
const { startPaymentService, updateSuccessfullPaymentService } =
  await import("../src/services/payments/payments.service.ts");

const userId = "00000000-0000-4000-8000-000000000001";
const planId = "00000000-0000-4000-8000-000000000002";
const paymentId = "00000000-0000-4000-8000-000000000003";
const subscriptionId = "00000000-0000-4000-8000-000000000004";
const checkoutId = "checkout-fixture";
const receipt = "RECEIPT01";
const price = 500;
const iso = "2026-01-01T00:00:00.000Z";
const log = { info() {}, warn() {}, error() {} };
const path = "/api/v1/payments";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.log = log;
  next();
});
app.use(path, router);
app.use(errorHandler);

let server;
let baseUrl;
before(async () => {
  await new Promise((resolve, reject) => {
    server = app.listen(0, "127.0.0.1", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}${path}`;
});
after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
  await db.$client.end();
});

async function request(route, { body, authenticated = true } = {}) {
  const headers = {};
  if (authenticated) headers.authorization = `Bearer ${jwt.sign({ userId }, jwtSecret)}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(baseUrl + route, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

// Keep the real Drizzle query builders and transactions; fake only the pg driver.
// Unexpected SQL is checked even when a controller catches the driver's error.
function database(t, ...steps) {
  const unexpected = [];
  const query = (statement, params = []) => {
    const sql = statement.text ?? statement;
    const step = steps.shift();
    if (!step || !step.sql.test(sql)) {
      unexpected.push(sql);
      throw new Error("Unexpected database query");
    }
    try {
      step.check?.(sql, params);
    } catch (error) {
      unexpected.push(error.message);
      throw error;
    }
    return { rows: step.rows ?? [] };
  };
  t.mock.method(db.$client, "query", query);
  t.mock.method(db.$client, "connect", async () => ({ query, release() {} }));
  t.after(() => {
    assert.deepEqual(unexpected, []);
    assert.deepEqual(steps.map(({ sql }) => String(sql)), [], "expected database queries");
  });
}

const begin = { sql: /^begin$/ };
const commit = { sql: /^commit$/ };
const rollback = { sql: /^rollback$/ };
const paymentRow = (status = "pending", checkout = checkoutId) =>
  [paymentId, userId, subscriptionId, price, "KES", "mpesa", status, null, checkout, null, iso];
const subscriptionRow = [subscriptionId, userId, planId, "pending", null, null, iso, iso];
const planRow = [planId, "Starter", [], price, 30, true, 0, iso, iso];

const readPayment = (rows) => ({
  sql: /from "payments" .*where .*"id" = \$1 and .*"user_id" = \$2/,
  check: (_sql, params) => assert.deepEqual(params.slice(0, 2), [paymentId, userId]),
  rows,
});

function mockProvider(t, pushOrQuery) {
  const oauth = t.mock.method(axios, "get", async () => ({
    data: { access_token: "fixture-token", expires_in: 60 },
  }));
  const post = t.mock.method(axios, "post", pushOrQuery ?? (() => {
    throw new Error("Unexpected provider request");
  }));
  return { oauth, post };
}

const startPayment = [
  { sql: /from "plans" /, rows: [planRow] },
  begin,
  { sql: /select .*from "plans" /, rows: [[planId, price]] },
  { sql: /^update "subscriptions"/ },
  { sql: /select .*from "subscriptions" / },
  { sql: /^insert into "subscriptions"/, rows: [subscriptionRow] },
  {
    sql: /^insert into "payments"/,
    check: (_sql, params) => assert.deepEqual(params, [userId, subscriptionId, price, "mpesa"]),
    rows: [paymentRow("pending", null)],
  },
  commit,
];

const paymentInput = { number: "0712345678", planId };
test("initiates a payment at the plan price and stores the provider checkout ID", async (t) => {
  database(t, ...startPayment, {
    sql: /^update "payments" set "checkout_request_id" = \$1 where "payments"."id" = \$2/,
    check: (_sql, params) => assert.deepEqual(params, [checkoutId, paymentId]),
  });
  const { post } = mockProvider(t, async () => ({
    data: { ResponseCode: "0", CheckoutRequestID: checkoutId },
  }));

  const result = await request("/lipa-na-mpesa", { body: paymentInput });
  assert.equal(result.status, 200);
  assert.equal(result.body.payment, paymentId);
  assert.equal(post.mock.callCount(), 1);
  const [url, payload, options] = post.mock.calls[0].arguments;
  assert.equal(url, provider + "/push");
  assert.equal(options.headers.Authorization, "Bearer fixture-token");
  assert.equal(payload.Amount, price);
  assert.equal(payload.PartyA, "254712345678");
  assert.equal(payload.PhoneNumber, "254712345678");
  assert.equal(payload.CallBackURL, process.env.MPESA_CALLBACKURL);
  assert.match(payload.Timestamp, /^\d{14}$/);
  assert.equal(Buffer.from(payload.Password, "base64").toString(), "174379test-passkey" + payload.Timestamp);
});

test("leaves payment pending when the provider accepts without returning a checkout ID", async (t) => {
  database(t, ...startPayment);
  mockProvider(t, async () => ({ data: { ResponseCode: "0" } }));
  const result = await request("/lipa-na-mpesa", { body: paymentInput });
  assert.equal(result.status, 202);
  assert.equal(result.body.status, "uncertain");
  assert.equal(result.body.paymentId, paymentId);
});

function transition(status, match, identifiers, rows = [paymentRow(status)]) {
  return {
    sql: /^update "payments" set .*where .*"status" = .*returning/,
    check: (sql, params) => {
      assert.match(sql, match);
      assert.equal(params[0], status);
      assert.deepEqual(params.slice(-identifiers.length), identifiers);
    },
    rows,
  };
}

function subscriptionTransition(status) {
  return {
    sql: /^update "subscriptions" set .*where \("subscriptions"."id" = .* and "subscriptions"."status" = /,
    check: (_sql, params) => {
      assert.equal(params[0], status);
      assert.deepEqual(params.slice(-2), [subscriptionId, "pending"]);
      if (status === "active") {
        const [, start, end] = params;
        assert.equal(Date.parse(end) - Date.parse(start), 30 * 24 * 60 * 60 * 1000);
      }
    },
    rows: [subscriptionRow],
  };
}

test("marks an initiated payment failed when the provider request times out", async (t) => {
  const abandon = transition("failed", /where .*"id" = /, [paymentId, "pending"]);
  database(t, ...startPayment, begin, abandon, subscriptionTransition("cancelled"), commit);
  mockProvider(t, async () => { throw new AxiosError("timeout", "ECONNABORTED"); });
  assert.equal((await request("/lipa-na-mpesa", { body: paymentInput })).status, 502);
});

test("rejects unauthorized initiation and malformed initiation input without writing payment data", async (t) => {
  database(t);
  const { oauth, post } = mockProvider(t);
  assert.equal((await request("/lipa-na-mpesa", { body: paymentInput, authenticated: false })).status, 401);
  assert.equal(oauth.mock.callCount(), 0);
  const invalid = await request("/lipa-na-mpesa", { body: { number: "", planId: "invalid" } });
  assert.equal(invalid.status, 400);
  assert.deepEqual(Object.keys(invalid.body.error).sort(), ["number", "planId"]);
  assert.equal(post.mock.callCount(), 0);
});

const statusPath = `/${paymentId}/status`;
test("rejects invalid and unowned payment IDs without querying payment status from M-Pesa", async (t) => {
  database(t, readPayment([]));
  const { post } = mockProvider(t);
  assert.equal((await request("/not-a-uuid/status")).status, 400);
  assert.equal((await request(statusPath)).status, 404);
  assert.equal(post.mock.callCount(), 0);
});

for (const [status, checkout] of [["cancelled", checkoutId], ["pending", null]]) {
  test(`returns local ${status} status when no provider query is needed`, async (t) => {
    database(t, readPayment([paymentRow(status, checkout)]));
    const { post } = mockProvider(t);
    assert.deepEqual(await request(statusPath), { status: 200, body: { status } });
    assert.equal(post.mock.callCount(), 0);
  });
}

for (const [code, status] of [[0, "successful"], ["1032", "cancelled"], ["1", "failed"], ["1037", "failed"], ["2001", "failed"]]) {
  test(`reconciles query result ${code} as ${status}`, async (t) => {
    const byPaymentId = status === "failed";
    database(t, readPayment([paymentRow()]), begin,
      transition(status, byPaymentId ? /where .*"id" = .*"checkout_request_id" = / : /where .*"checkout_request_id" = /,
        byPaymentId ? [paymentId, "pending", checkoutId] : [checkoutId, "pending"]),
      subscriptionTransition(status === "successful" ? "active" : "cancelled"), commit);
    const { post } = mockProvider(t, async () => ({ data: { ResultCode: code, ResultDesc: "Provider result" } }));
    assert.deepEqual(await request(statusPath), {
      status: 200,
      body: { status, resultCode: String(code), message: "Provider result" },
    });
    assert.equal(post.mock.callCount(), 1);
    const [url, payload, options] = post.mock.calls[0].arguments;
    assert.equal(url, provider + "/query");
    assert.equal(payload.CheckoutRequestID, checkoutId);
    assert.equal(options.headers.Authorization, "Bearer fixture-token");
  });
}

for (const [label, response, expected] of [
  ["unknown result", async () => ({ data: { ResultCode: "9999" } }), "pending"],
  ["missing result", async () => ({ data: {} }), "pending"],
  ["provider still processing", async () => {
    throw Object.assign(new AxiosError("processing"), { response: { data: { errorCode: "500.001.1001" } } });
  }, "pending"],
  ["provider transport error", async () => { throw new AxiosError("offline"); }, null],
]) {
  test(`does not change payment state for a query with ${label}`, async (t) => {
    database(t, readPayment([paymentRow()]));
    const { post } = mockProvider(t, response);
    const result = await request(statusPath);
    assert.equal(post.mock.callCount(), 1);
    if (expected) assert.deepEqual(result, { status: 200, body: { status: expected } });
    else assert.equal(result.status, 502);
  });
}

function callback(code, items) {
  return { Body: { stkCallback: {
    CheckoutRequestID: checkoutId, ResultCode: code, ResultDesc: "Callback received",
    ...(items && { CallbackMetadata: { Item: items } }),
  } } };
}
const metadata = [
  { Name: "MpesaReceiptNumber", Value: receipt },
  { Name: "PhoneNumber" },
  { Name: "Amount", Value: String(price) },
];
const sendCallback = (body) => request("/callback", { body, authenticated: false });
const callbackPaymentUpdate = (rows, paidAmount = price) => {
  const paymentUpdate = transition(
    "successful",
    /"transaction_reference" = .*where .*"checkout_request_id" = .*"amount" = /,
    [checkoutId, "pending", paidAmount],
    rows,
  );
  return {
    ...paymentUpdate,
    check: (sql, params) => {
      paymentUpdate.check(sql, params);
      const [, receiptPlaceholder] = sql.match(/"transaction_reference" = \$(\d+)/);
      assert.equal(params[Number(receiptPlaceholder) - 1], receipt);
    },
  };
};

test("activates a pending subscription after a successful callback with a matching amount", async (t) => {
  database(t, begin, callbackPaymentUpdate([paymentRow("successful")]), subscriptionTransition("active"), commit);
  assert.deepEqual(await sendCallback(callback(0, metadata)), {
    status: 200, body: { code: 0, message: "Callback received" },
  });
});

test("backfills a receipt only on an already successful payment when the callback loses the race", async (t) => {
  database(t, begin, callbackPaymentUpdate([]), commit, {
    sql: /^update "payments" set "transaction_reference" = .*where .*"checkout_request_id" = .*"status" = /,
    check: (_sql, params) => assert.deepEqual(params, [receipt, checkoutId, "successful"]),
    rows: [paymentRow("successful")],
  });
  assert.equal((await sendCallback(callback(0, metadata))).status, 200);
});

for (const [code, status] of [[1032, "cancelled"], [999, "failed"]]) {
  test(`applies a ${status} callback and cancels the pending subscription`, async (t) => {
    database(t, begin, transition(status, /where .*"checkout_request_id" = /, [checkoutId, "pending"]),
      subscriptionTransition("cancelled"), commit);
    assert.deepEqual(await sendCallback(callback(code)), {
      status: 200, body: { code, message: "Callback received" },
    });
  });
}

test("acknowledges incomplete callbacks without mutating payment state", async (t) => {
  database(t);
  assert.deepEqual(await sendCallback({}), { status: 200, body: { ResultCode: 0, ResultDesc: "Accepted" } });
  for (const items of [undefined, [metadata[2]], [metadata[0], { Name: "Amount", Value: "not numeric" }]]) {
    assert.deepEqual(await sendCallback(callback(0, items)), {
      status: 200, body: { message: "Success callback missing amount or receipt number" },
    });
  }
});

test("a rejected callback amount does not activate the subscription", async (t) => {
  database(t, begin, callbackPaymentUpdate([], price - 1), commit);
  assert.deepEqual(await updateSuccessfullPaymentService({
    checkoutRequestId: checkoutId, transactionReference: receipt, paidAmount: price - 1,
  }), { processed: false });
});

test("starting payment for a missing plan rolls back before creating a subscription", async (t) => {
  database(t, begin, { sql: /^select .*from "plans" / }, rollback);
  await assert.rejects(startPaymentService(userId, planId), { statusCode: 404, message: "Plan not found" });
});

test("a stale successful query does not activate a subscription twice", async (t) => {
  database(t, readPayment([paymentRow()]), begin,
    transition("successful", /where .*"checkout_request_id" = /, [checkoutId, "pending"], []), commit);
  mockProvider(t, async () => ({ data: { ResultCode: "0" } }));
  assert.deepEqual(await request(statusPath), {
    status: 200, body: { status: "successful", resultCode: "0" },
  });
});

test("a duplicate plan name is reported as a conflict", async (t) => {
  database(t, { sql: /^insert into "plans" .*on conflict \("name"\) do nothing/ });
  await assert.rejects(createPlansService({ name: "Starter", price, durationDays: 30 }), {
    statusCode: 409, message: "A plan with this name already exists",
  });
});

test("token middleware reuses the token until the refresh boundary", async (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  let count = 0;
  const oauth = t.mock.method(axios, "get", async () => ({
    data: { access_token: `token-${++count}`, expires_in: "120" },
  }));
  const getToken = async () => {
    const req = { log };
    const next = t.mock.fn();
    await getAccessToken(req, {}, next);
    assert.deepEqual(next.mock.calls.map(({ arguments: args }) => args), [[]]);
    return req.accessToken;
  };

  assert.equal(await getToken(), "token-1");
  t.mock.timers.tick(59_999);
  assert.equal(await getToken(), "token-1");
  t.mock.timers.tick(1);
  assert.equal(await getToken(), "token-2");
  assert.equal(oauth.mock.callCount(), 2);
  assert.deepEqual(oauth.mock.calls[0].arguments, [provider + "/oauth", {
    headers: { Authorization: `Basic ${Buffer.from("test-key:test-secret").toString("base64")}` },
    timeout: 10_000,
  }]);
});

test("token middleware turns a missing token into a 502 error", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 120_000 });
  t.mock.method(axios, "get", async () => ({ data: {} }));
  const req = { log };
  const next = t.mock.fn();
  await getAccessToken(req, {}, next);
  assert.equal(req.accessToken, undefined);
  assert.equal(next.mock.callCount(), 1);
  assert.equal(next.mock.calls[0].arguments[0].statusCode, 502);
});

test("payment validation enforces phone string length and a UUID plan ID", () => {
  for (const number of ["1", "0712345678"]) {
    assert.equal(paymentSchema.safeParse({ body: { number, planId } }).success, true);
  }
  for (const body of [{ number: "07123456789", planId }, { number: 712345678, planId }, { number: "1" }]) {
    assert.equal(paymentSchema.safeParse({ body }).success, false);
  }
});

test("provider timestamp crosses into the next calendar year at Nairobi midnight", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2025-12-31T21:00:00Z") });
  assert.equal(getTimestamp(), "20260101000000");
});
