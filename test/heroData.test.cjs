const assert = require("node:assert/strict");
const { test } = require("node:test");
const initialData = require("../dist/data/characters.json");

function freshService() {
  const path = require.resolve("../dist/services/heroData");
  delete require.cache[path];
  return require(path);
}

function hero(role, name) {
  const subroles = { tank: "stalwart", damage: "flanker", support: "medic" };
  return {
    key: name.toLowerCase(),
    name,
    portrait: "https://example.com/hero.png",
    role,
    subrole: subroles[role],
    gamemodes: ["quickplay"],
  };
}

function response(role, name) {
  return { ok: true, json: async () => [hero(role, name)] };
}

test("concurrent refreshes share requests and successful data expires after a day", async (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls++;
    assert.ok(options.signal instanceof AbortSignal);
    await gate;
    const role = new URL(url).searchParams.get("role");
    return response(role, role);
  });

  const { getHeroData } = freshService();
  const first = getHeroData();
  const second = getHeroData();
  assert.equal(calls, 3);
  release();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.deepEqual(firstResult, secondResult);
  assert.deepEqual(firstResult.tank, [hero("tank", "tank")]);
  await getHeroData();
  assert.equal(calls, 3);

  now += 24 * 60 * 60 * 1000;
  await getHeroData();
  assert.equal(calls, 6);
});

test("failed refreshes log, retain the previous complete data, and retry", async (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  t.mock.method(Math, "random", () => 0);
  const errors = [];
  t.mock.method(console, "error", (...args) => errors.push(args));
  let attempt = 0;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    const role = new URL(url).searchParams.get("role");
    calls++;
    if (attempt === 0 && role === "tank") throw new Error("offline");
    if (attempt === 2 && role === "damage") {
      return { ok: false, status: 503 };
    }
    if (attempt === 3 && role === "support") {
      return response(role, "");
    }
    return response(role, `${role}-${attempt}`);
  });

  const { getHeroData } = freshService();
  assert.deepEqual(await getHeroData(), initialData);
  assert.equal(errors.length, 1);
  assert.equal(calls, 3);

  attempt = 1;
  now += 2499;
  assert.deepEqual(await getHeroData(), initialData);
  assert.equal(calls, 3);
  now++;
  const cached = await getHeroData();
  assert.deepEqual(cached.tank, [hero("tank", "tank-1")]);
  assert.equal(calls, 6);
  now += 24 * 60 * 60 * 1000;

  attempt = 2;
  assert.deepEqual(await getHeroData(), cached);
  attempt = 3;
  now += 2500;
  assert.deepEqual(await getHeroData(), cached);
  assert.equal(errors.length, 3);
  assert.equal(calls, 12);

  attempt = 4;
  now += 4999;
  assert.deepEqual(await getHeroData(), cached);
  assert.equal(calls, 12);
  now++;
  const refreshed = await getHeroData();
  assert.deepEqual(refreshed.support, [hero("support", "support-4")]);
  assert.equal(calls, 15);
});

test("retry delays increase to a bounded maximum", async (t) => {
  let now = 1000;
  let calls = 0;
  t.mock.method(Date, "now", () => now);
  t.mock.method(Math, "random", () => 0);
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    throw new Error("offline");
  });
  const { getHeroData } = freshService();

  for (const delay of [
    2500, 5000, 10000, 20000, 40000, 80000, 150000, 150000,
  ]) {
    await getHeroData();
    const callsAfterFailure = calls;
    now += delay - 1;
    await getHeroData();
    assert.equal(calls, callsAfterFailure);
    now++;
  }
  await getHeroData();
  assert.equal(calls, 27);
});

test(
  "failed refresh cancels and waits for other requests before retrying",
  { timeout: 2000 },
  async (t) => {
    t.mock.method(console, "error", () => {});
    let calls = 0;
    let aborted = 0;
    let notifyAborted;
    const bothAborted = new Promise((resolve) => {
      notifyAborted = resolve;
    });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    t.mock.method(globalThis, "fetch", async (url, { signal }) => {
      calls++;
      if (new URL(url).searchParams.get("role") === "tank") {
        throw new Error("offline");
      }
      return new Promise((resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => {
            aborted++;
            if (aborted === 2) notifyAborted();
            gate.then(() => reject(new Error("aborted")));
          },
          { once: true },
        );
      });
    });
    const { getHeroData } = freshService();
    const first = getHeroData();
    await bothAborted;
    const second = getHeroData();
    assert.equal(calls, 3);
    release();
    assert.deepEqual(await Promise.all([first, second]), [
      initialData,
      initialData,
    ]);
    assert.equal(aborted, 2);
    await getHeroData();
    assert.equal(calls, 3);
  },
);

test("new subroles and game modes remain compatible", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    const role = new URL(url).searchParams.get("role");
    return {
      ok: true,
      json: async () => [
        {
          ...hero(role, role),
          subrole: "new-subrole",
          gamemodes: ["new-mode"],
        },
      ],
    };
  });
  const { getHeroData } = freshService();
  const data = await getHeroData();
  assert.equal(data.tank[0].subrole, "new-subrole");
  assert.deepEqual(data.tank[0].gamemodes, ["new-mode"]);
});

test("malformed API hero responses are rejected", async (t) => {
  t.mock.method(console, "error", () => {});
  const invalidHeroes = [
    { name: "Support" },
    { ...hero("support", "Support"), role: "tank" },
    { ...hero("support", "Support"), subrole: "" },
    { ...hero("support", "Support"), subrole: null },
    { ...hero("support", "Support"), gamemodes: [] },
    { ...hero("support", "Support"), gamemodes: [42] },
    { ...hero("support", "Support"), gamemodes: [" "] },
    { ...hero("support", "Support"), portrait: "not a URL" },
  ];
  let invalid;
  t.mock.method(globalThis, "fetch", async (url) => {
    const role = new URL(url).searchParams.get("role");
    if (role === "support") return { ok: true, json: async () => [invalid] };
    return response(role, role);
  });

  for (invalid of invalidHeroes) {
    const { getHeroData } = freshService();
    assert.deepEqual(await getHeroData(), initialData);
  }
});
