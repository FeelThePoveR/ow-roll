const assert = require("node:assert/strict");
const { test } = require("node:test");
const Roll = require("../dist/commands/Roll").default;

function interaction(commandName, names, events = []) {
  return {
    commandName,
    options: { getString: () => names },
    deferReply: async () => events.push("defer"),
    reply: async (value) => events.push(value),
    editReply: async (value) => events.push(value),
  };
}

test("roll commands use only the selected roles and keep heroes unique", async (t) => {
  const heroes = {
    tank: Array.from({ length: 6 }, (_, i) => ({
      name: `Tank ${String(i).padStart(2, "0")}`,
    })),
    damage: Array.from({ length: 12 }, (_, i) => ({
      name: `Damage ${String(i).padStart(2, "0")}`,
    })),
    support: Array.from({ length: 12 }, (_, i) => ({
      name: `Support ${String(i).padStart(2, "0")}`,
    })),
  };
  let fetches = 0;
  const events = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(events[0], "defer");
    fetches++;
    const role = new URL(url).searchParams.get("role");
    assert.ok(Object.hasOwn(heroes, role));
    const subroles = { tank: "stalwart", damage: "flanker", support: "medic" };
    return {
      ok: true,
      json: async () =>
        heroes[role].map((hero) => ({
          ...hero,
          key: hero.name.toLowerCase().replace(" ", "-"),
          portrait: "https://example.com/hero.png",
          role,
          subrole: subroles[role],
          gamemodes: ["quickplay"],
        })),
    };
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
    ["roll", ["tank", "damage", "support"], "a,b,c,d,e,f"],
    ["roll-damage", ["damage"], "a,b,c,d,e,f,g,h,i,j,k,l"],
  ]) {
    events.length = 0;
    await Roll.execute(interaction(commandName, names, events));

    assert.equal(events[0], "defer");
    const fields = events[1].embeds[0].toJSON().fields;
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

test("invalid inputs receive actionable errors", async () => {
  for (const [commandName, names, error, deferred] of [
    ["roll", "alice, ,bob", /non-empty/, false],
    ["roll", "a,b,c,d,e,f,g", /up to 6 players/, false],
    ["roll-tank", "a,b,c,d,e,f,g,h,i,j,k,l,m", /up to 12 players/, false],
    ["roll-tank", "x".repeat(1019), /at most 1018 characters/, false],
    ["roll-tank", "a,b,c,d,e,f,g", /Not enough tank heroes/, true],
    [
      "roll",
      Array(6).fill("x".repeat(995)).join(","),
      /too long to display/,
      true,
    ],
  ]) {
    const events = [];
    await Roll.execute(interaction(commandName, names, events));
    assert.equal(events.length, deferred ? 2 : 1);
    if (deferred) assert.equal(events[0], "defer");
    assert.match(events.at(-1).content, error);
    if (!deferred) assert.equal(events[0].ephemeral, true);
  }
});

test("rolls accept Discord's exact field and embed text limits", async () => {
  const fieldEvents = [];
  await Roll.execute(interaction("roll-tank", "x".repeat(1018), fieldEvents));
  assert.equal(fieldEvents[1].embeds[0].toJSON().fields[0].value.length, 1024);

  const names = Array(6).fill("x".repeat(950));
  const embedEvents = [];
  await Roll.execute(interaction("roll", names.join(","), embedEvents));
  const fields = embedEvents[1].embeds[0].toJSON().fields;
  assert.equal(
    fields.reduce(
      (length, field) => length + field.name.length + field.value.length,
      0,
    ),
    6000,
  );

  names[0] += "x";
  const tooLongEvents = [];
  await Roll.execute(interaction("roll", names.join(","), tooLongEvents));
  assert.match(tooLongEvents[1].content, /too long to display/);
});
