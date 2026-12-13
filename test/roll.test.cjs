const assert = require("node:assert/strict");
const { test } = require("node:test");
const Roll = require("../dist/commands/Roll").default;

test("roll commands use only the selected roles and keep heroes unique", async (t) => {
  const heroes = {
    tank: [{ name: "Tank 1" }, { name: "Tank 2" }],
    damage: [{ name: "Damage 1" }, { name: "Damage 2" }, { name: "Damage 3" }],
    support: [
      { name: "Support 1" },
      { name: "Support 2" },
      { name: "Support 3" },
    ],
  };
  let fetches = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    fetches++;
    const role = new URL(url).searchParams.get("role");
    assert.ok(Object.hasOwn(heroes, role));
    return { ok: true, json: async () => heroes[role] };
  });

  assert.deepEqual(
    Roll.data.map((command) => command.toJSON().name),
    ["roll", "roll-tank", "roll-damage", "roll-support"],
  );
  for (const command of Roll.data) {
    const options = command.toJSON().options;
    assert.equal(options[0].name, "names");
    assert.equal(options[0].required, true);
  }

  for (const [commandName, roles, names] of [
    ["roll", ["tank", "damage", "support"], "alice,bob"],
    ["roll-tank", ["tank"], "alice,bob"],
    ["roll-damage", ["damage"], "alice,bob,charlie"],
    ["roll-support", ["support"], "alice,bob,charlie"],
  ]) {
    let response;
    await Roll.execute({
      commandName,
      options: { getString: () => names },
      reply: async (value) => {
        response = value;
      },
    });

    const fields = response.embeds[0].toJSON().fields;
    const playerCount = names.split(",").length;
    assert.equal(fields.length, playerCount * (roles.length + 1));
    for (const [index, role] of roles.entries()) {
      const rolled = [];
      for (let player = 0; player < playerCount; player++) {
        const field = fields[player * (roles.length + 1) + index + 1];
        assert.equal(field.name.toLowerCase(), role);
        assert.ok(heroes[role].some((hero) => hero.name === field.value));
        rolled.push(field.value);
      }
      assert.equal(new Set(rolled).size, playerCount);
    }
  }
  assert.equal(fetches, 3);
});
