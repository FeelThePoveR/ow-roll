const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawnSync } = require("node:child_process");
const { Client, GatewayIntentBits, Routes } = require("discord.js");
const { REST, DiscordAPIError } = require("@discordjs/rest");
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
    let resolveReplyError;
    let resolveRegistrationError;
    t.mock.method(console, "error", (...args) => {
      if (args[0] === "Failed to send command error response:") {
        resolveReplyError(args[1]);
      }
      if (args[0] === "Failed to register commands for new guild 404:") {
        resolveRegistrationError(args[1]);
      }
    });
    t.mock.method(Roll, "execute", async () => {
      throw new Error("test failure");
    });
    t.mock.method(Math, "random", () => 0);
    t.mock.method(globalThis, "setTimeout", (callback) => {
      queueMicrotask(callback);
    });
    let resolveRegistration;
    const registration = new Promise((resolve) => {
      resolveRegistration = resolve;
    });
    const startupCalls = [];
    let releaseFirstGuild;
    const firstGuildGate = new Promise((resolve) => {
      releaseFirstGuild = resolve;
    });
    let resolveSecondGuild;
    const secondGuildStarted = new Promise((resolve) => {
      resolveSecondGuild = resolve;
    });
    let attempts = 0;
    let permanentAttempts = 0;
    t.mock.method(REST.prototype, "put", async (route, options) => {
      if (route.includes("/guilds/201/")) {
        startupCalls.push("201");
        await firstGuildGate;
        return;
      }
      if (route.includes("/guilds/202/")) {
        startupCalls.push("202");
        resolveSecondGuild();
        return;
      }
      if (route.includes("/guilds/404/")) {
        permanentAttempts++;
        throw new DiscordAPIError(
          { code: 50013, message: "Missing permissions" },
          50013,
          403,
          "PUT",
          "https://example.com",
          { body: [], files: [] },
        );
      }
      if (++attempts === 1) {
        throw Object.assign(new Error("connection reset"), {
          code: "ECONNRESET",
        });
      }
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
    assert.equal(attempts, 2);
    assert.equal(
      registered.route,
      Routes.applicationGuildCommands("test-client", "123"),
    );
    assert.deepEqual(
      registered.options.body.map((command) => command.name),
      ["roll", "roll-tank", "roll-damage", "roll-support"],
    );

    client.guilds.cache.set("201", { id: "201", name: "First" });
    client.guilds.cache.set("202", { id: "202", name: "Second" });
    client.emit("clientReady", { user: { setActivity: () => {} } });
    await secondGuildStarted;
    assert.deepEqual(startupCalls, ["201", "202"]);
    releaseFirstGuild();

    const registrationError = await new Promise((resolve) => {
      resolveRegistrationError = resolve;
      client.emit("guildCreate", { id: "404", name: "Forbidden" });
    });
    assert.equal(registrationError.status, 403);
    assert.equal(permanentAttempts, 1);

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

    for (const deferred of [false, true]) {
      const replyError = await new Promise((resolve) => {
        resolveReplyError = resolve;
        const fail = async () => {
          throw new Error("reply failed");
        };
        client.emit("interactionCreate", {
          isChatInputCommand: () => true,
          commandName: "roll",
          deferred,
          replied: false,
          reply: fail,
          editReply: fail,
        });
      });
      assert.equal(replyError.message, "reply failed");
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
