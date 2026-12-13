import { Client, Events, GatewayIntentBits, Routes } from "discord.js";
import { REST } from "@discordjs/rest";
import Roll from "./commands/Roll";
import { retryCommandRegistration } from "./services/commandRegistration";
import * as dotenv from "dotenv";
dotenv.config();

function requireEnv(name: "DISCORD_TOKEN" | "CLIENT_ID"): string {
  const value = process.env[name];
  if (!value?.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const TOKEN = requireEnv("DISCORD_TOKEN");
const CLIENT_ID = requireEnv("CLIENT_ID");

console.log("Bot is starting...");

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

const rest = new REST({ version: "10" }).setToken(TOKEN);

async function registerGuildCommands(guildId: string) {
  const commands = Roll.data.map((command) => command.toJSON());
  await retryCommandRegistration(guildId, () =>
    rest.put(Routes.applicationGuildCommands(CLIENT_ID, guildId), {
      body: commands,
    }),
  );
}

async function registerAllGuildCommands() {
  await Promise.all(
    Array.from(client.guilds.cache.values(), async (guild) => {
      try {
        await registerGuildCommands(guild.id);
        console.log(
          `Registered commands for guild: ${guild.name} (${guild.id})`,
        );
      } catch (err) {
        console.error(
          `Failed to register commands for guild ${guild.id}:`,
          err,
        );
      }
    }),
  );
}

client.once(Events.ClientReady, async (c) => {
  c.user.setActivity("Keep rollin', rollin', rollin', rollin'");
  console.log("Discord bot ready!");
  await registerAllGuildCommands();
});

client.on(Events.GuildCreate, async (guild) => {
  try {
    await registerGuildCommands(guild.id);
    console.log(
      `Registered commands for new guild: ${guild.name} (${guild.id})`,
    );
  } catch (err) {
    console.error(
      `Failed to register commands for new guild ${guild.id}:`,
      err,
    );
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (Roll.data.some((command) => command.name === interaction.commandName)) {
    try {
      await Roll.execute(interaction);
    } catch (error) {
      console.error(error);
      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.editReply({
            content: "There was an error while executing this command!",
            embeds: [],
          });
        } else {
          await interaction.reply({
            content: "There was an error while executing this command!",
            ephemeral: true,
          });
        }
      } catch (replyError) {
        console.error("Failed to send command error response:", replyError);
      }
    }
  }
});

client.login(TOKEN);
