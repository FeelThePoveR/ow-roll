import { EmbedBuilder } from "@discordjs/builders";
import { APIEmbedField, ChatInputCommandInteraction } from "discord.js";
import Chance from "chance";
import { commands, commandData } from "./rollConfig";
import { getHeroData } from "../services/heroData";

const chance = new Chance();
const discordMaxLineLength = 61;
const maxEmbedFields = 25;
const maxFieldValueLength = 1024;
const maxEmbedTextLength = 6000;

const Roll = {
  data: commandData,
  async execute(interaction: ChatInputCommandInteraction) {
    const command = commands.find(
      (command) => command.name === interaction.commandName,
    );
    if (!command)
      throw new Error(`Unknown roll command: ${interaction.commandName}`);

    const namesList = interaction.options
      .getString("names", true)
      .split(",")
      .map((name) => {
        const trimmed = name.trim();
        return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
      });

    if (namesList.some((name) => !name)) {
      await interaction.reply({
        content: "Enter a non-empty name for each player.",
        ephemeral: true,
      });
      return;
    }

    const maxPlayers = Math.floor(maxEmbedFields / (command.roles.length + 1));
    if (namesList.length > maxPlayers) {
      await interaction.reply({
        content: `This command supports up to ${maxPlayers} players.`,
        ephemeral: true,
      });
      return;
    }

    if (namesList.some((name) => name.length + 6 > maxFieldValueLength)) {
      await interaction.reply({
        content: `Each player name must be at most ${maxFieldValueLength - 6} characters.`,
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply();
    const heroes = await getHeroData();

    const roles = {
      tank: { name: "Tank", characters: heroes.tank },
      damage: { name: "Damage", characters: heroes.damage },
      support: { name: "Support", characters: heroes.support },
    };
    const unavailableRole = command.roles.find(
      (role) => namesList.length > roles[role].characters.length,
    );
    if (unavailableRole) {
      await interaction.editReply({
        content: `Not enough ${unavailableRole} heroes for ${namesList.length} unique rolls.`,
      });
      return;
    }

    const rolls = command.roles.map((role) => ({
      ...roles[role],
      indices: chance.unique(chance.natural, namesList.length, {
        min: 0,
        max: roles[role].characters.length - 1,
      }),
    }));

    const fields: APIEmbedField[] = [];

    for (let i = 0; i < namesList.length; i++) {
      const separatorLength =
        Math.floor(discordMaxLineLength - namesList[i].length) / 2;
      fields.push({
        name: " ",
        value:
          "```" +
          namesList[i]
            .padStart(separatorLength + namesList[i].length, "-")
            .padEnd(discordMaxLineLength, "-") +
          "```",
      });

      for (const roll of rolls) {
        fields.push({
          name: roll.name,
          value: roll.characters[roll.indices[i]].name,
          inline: true,
        });
      }
    }

    const textLength = fields.reduce(
      (total, field) => total + field.name.length + field.value.length,
      0,
    );
    if (textLength > maxEmbedTextLength) {
      await interaction.editReply({
        content: "The player names are too long to display in one roll.",
      });
      return;
    }

    const embed = new EmbedBuilder().setColor(0x0099ff).addFields(fields);

    await interaction.editReply({ embeds: [embed] });
  },
};

export default Roll;
