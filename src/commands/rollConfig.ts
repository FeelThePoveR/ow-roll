import { SlashCommandBuilder } from "@discordjs/builders";

export const commands = [
  {
    name: "roll",
    description: "Roll for your next OW characters",
    roles: ["tank", "damage", "support"],
  },
  {
    name: "roll-tank",
    description: "Roll for your next tank characters",
    roles: ["tank"],
  },
  {
    name: "roll-damage",
    description: "Roll for your next damage characters",
    roles: ["damage"],
  },
  {
    name: "roll-support",
    description: "Roll for your next support characters",
    roles: ["support"],
  },
] as const;

export const commandData = commands.map((command) =>
  new SlashCommandBuilder()
    .setName(command.name)
    .setDescription(command.description)
    .addStringOption((option) =>
      option
        .setName("names")
        .setDescription(
          "Name of people that you want to roll characters for (split by a ',')",
        )
        .setRequired(true),
    ),
);
