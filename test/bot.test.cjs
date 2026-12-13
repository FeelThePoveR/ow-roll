const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawnSync } = require("node:child_process");
const { Client, GatewayIntentBits, Routes } = require("discord.js");
const { REST } = require("@discordjs/rest");
const Roll = require("../dist/commands/Roll").default;

test(
  "registers commands for new guilds and handles command errors",
  { timeout: 3000 },
  async (t) => {
    let client;
    t.mock.method(Client.prototype, "login", async function () {
      client = this;
      return "test-token";
    });
    t.mock.method(require("dotenv"), "config", () => ({}));
    t.mock.method(console, "log", () => {});
    t.mock.method(console, "error", () => {});
    t.mock.method(Roll, "execute", async () => {
      throw new Error("test failure");
    });
    let resolveRegistration;
    const registration = new Promise((resolve) => {
      resolveRegistration = resolve;
    });
    t.mock.method(REST.prototype, "put", async (route, options) => {
      resolveRegistration({ route, options });
    });

    const token = process.env.DISCORD_TOKEN;
    const clientId = process.env.CLIENT_ID;
    process.env.DISCORD_TOKEN = "test-token";
    process.env.CLIENT_ID = "test-client";
    t.after(() => {
      if (token === undefined) delete process.env.DISCORD_TOKEN;
      else process.env.DISCORD_TOKEN = token;
      if (clientId === undefined) delete process.env.CLIENT_ID;
      else process.env.CLIENT_ID = clientId;
    });

    require("../dist/Bot");

    assert.ok(client.options.intents.has(GatewayIntentBits.Guilds));
    client.emit("guildCreate", { id: "123", name: "Test guild" });
    const registered = await registration;
    assert.equal(
      registered.route,
      Routes.applicationGuildCommands("test-client", "123"),
    );
    assert.deepEqual(
      registered.options.body.map((command) => command.name),
      ["roll", "roll-tank", "roll-damage", "roll-support"],
    );

    for (const deferred of [false, true]) {
      const result = await new Promise((resolve) => {
        client.emit("interactionCreate", {
          isChatInputCommand: () => true,
          commandName: "roll",
          deferred,
          replied: false,
          reply: async (value) => resolve({ method: "reply", value }),
          editReply: async (value) => resolve({ method: "editReply", value }),
        });
      });
      assert.equal(result.method, deferred ? "editReply" : "reply");
      assert.match(result.value.content, /error while executing/);
      if (!deferred) assert.equal(result.value.ephemeral, true);
    }
  },
);

test("startup reports missing or blank credentials without connecting", () => {
  for (const [token, clientId, missing] of [
    ["", "test-client", "DISCORD_TOKEN"],
    ["test-token", "  ", "CLIENT_ID"],
  ]) {
    const result = spawnSync(
      process.execPath,
      ["-e", 'require("dotenv").config = () => ({}); require("./dist/Bot")'],
      {
        cwd: require("node:path").resolve(__dirname, ".."),
        env: { ...process.env, DISCORD_TOKEN: token, CLIENT_ID: clientId },
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 1);
    assert.match(
      result.stderr,
      new RegExp(`Missing required environment variable: ${missing}`),
    );
    assert.doesNotMatch(result.stderr, /test-token/);
  }
});
