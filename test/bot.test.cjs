const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Client } = require("discord.js");
const Roll = require("../dist/commands/Roll").default;

test("command errors use the correct reply method before and after deferral", async (t) => {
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
});
