const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  DiscordAPIError,
  HTTPError,
  RateLimitError,
} = require("@discordjs/rest");
const {
  retryCommandRegistration,
} = require("../dist/services/commandRegistration");

function mockDelays(t) {
  const delays = [];
  t.mock.method(Math, "random", () => 0);
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "setTimeout", (callback, delay) => {
    delays.push(delay);
    queueMicrotask(callback);
  });
  return delays;
}

function httpError(status) {
  return new HTTPError(status, "test", "PUT", "https://example.com", {
    body: [],
    files: [],
  });
}

function rateLimitError(retryAfter) {
  return new RateLimitError({
    timeToReset: retryAfter,
    limit: 1,
    method: "PUT",
    hash: "test",
    url: "https://example.com",
    route: "/test",
    majorParameter: "test",
    global: false,
    retryAfter,
    sublimitTimeout: 0,
    scope: "user",
  });
}

test("retries transient network and server failures before succeeding", async (t) => {
  const delays = mockDelays(t);
  const networkError = Object.assign(new Error("reset"), {
    code: "ECONNRESET",
  });
  let attempts = 0;
  await retryCommandRegistration("123", async () => {
    attempts++;
    if (attempts === 1)
      throw new TypeError("fetch failed", { cause: networkError });
    if (attempts === 2) throw httpError(503);
  });
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [500, 1000]);
});

test("stops after the bounded number of transient attempts", async (t) => {
  const delays = mockDelays(t);
  const error = httpError(503);
  let attempts = 0;
  await assert.rejects(
    retryCommandRegistration("123", async () => {
      attempts++;
      throw error;
    }),
    (actual) => actual === error,
  );
  assert.equal(attempts, 5);
  assert.deepEqual(delays, [500, 1000, 2000, 4000]);
});

test("does not retry permanent Discord or unexpected errors", async (t) => {
  const delays = mockDelays(t);
  const forbidden = new DiscordAPIError(
    { code: 50013, message: "Missing permissions" },
    50013,
    403,
    "PUT",
    "https://example.com",
    { body: [], files: [] },
  );
  for (const error of [forbidden, new Error("unexpected")]) {
    let attempts = 0;
    await assert.rejects(
      retryCommandRegistration("123", async () => {
        attempts++;
        throw error;
      }),
      (actual) => actual === error,
    );
    assert.equal(attempts, 1);
  }
  assert.deepEqual(delays, []);
});

test("respects rate-limit delays and rejects excessive waits", async (t) => {
  const delays = mockDelays(t);
  let attempts = 0;
  await retryCommandRegistration("123", async () => {
    if (++attempts === 1) throw rateLimitError(9000);
  });
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [9000]);

  const error = rateLimitError(60001);
  await assert.rejects(
    retryCommandRegistration("123", async () => {
      throw error;
    }),
    (actual) => actual === error,
  );
  assert.deepEqual(delays, [9000]);
});
