const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  findDifferences,
  checkHeroSnapshot,
} = require("../scripts/check-heroes.cjs");

test("snapshot comparison ignores ordering but detects differences and duplicates", () => {
  const bundled = {
    tank: [{ name: "D.Va" }, { name: "Orisa" }],
    damage: [{ name: "Tracer" }],
    support: [{ name: "Ana" }],
  };
  const current = {
    tank: [{ name: "Orisa" }, { name: "D.Va" }],
    damage: [{ name: "Tracer" }, { name: "New hero" }],
    support: [{ name: "Ana" }, { name: "Ana" }],
  };
  const differences = findDifferences(bundled, current);
  assert.deepEqual(
    differences.map((entry) => entry.role),
    ["damage", "support"],
  );
  assert.deepEqual(differences[0].snapshot, ["Tracer"]);
  assert.deepEqual(differences[0].live, ["New hero", "Tracer"]);
  assert.deepEqual(findDifferences(bundled, bundled), []);
});

test("snapshot check fails when the API fails instead of using the fallback", async (t) => {
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 503 }));
  await assert.rejects(checkHeroSnapshot(), /Hero API returned 503/);
});
