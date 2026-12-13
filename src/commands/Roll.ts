import { SlashCommandBuilder, EmbedBuilder } from "@discordjs/builders";
import { ChatInputCommandInteraction } from "discord.js";
import characterData from "../data/characters.json";
import Chance from "chance";

const commands = [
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

let damageCharacters = characterData.damage;
let supportCharacters = characterData.support;
let tankCharacters = characterData.tank;

const chance = new Chance();
const discordMaxLineLength = 61;

const msPerDay = 8.64e7;
let lastFetchDate: Date;

const Roll = {
  data: commands.map((command) =>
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
  ),
  async execute(interaction: ChatInputCommandInteraction) {
    const command = commands.find(
      (command) => command.name === interaction.commandName,
    );
    if (!command)
      throw new Error(`Unknown roll command: ${interaction.commandName}`);

    const namesString = interaction.options.getString("names", true);

    const tempNamesList = namesString.split(",");

    let namesList = [] as any[];

    tempNamesList.forEach((element: string) => {
      element = element.trim();
      element = element.charAt(0).toUpperCase() + element.slice(1);

      namesList.push(element);
    });

    if (!lastFetchDate) {
      lastFetchDate = new Date();

      await fetchCharacterData();
    } else if (hasDayPassed()) {
      lastFetchDate = new Date();

      await fetchCharacterData();
    }

    const roles = {
      tank: { name: "Tank", characters: tankCharacters },
      damage: { name: "Damage", characters: damageCharacters },
      support: { name: "Support", characters: supportCharacters },
    };
    const rolls = command.roles.map((role) => ({
      ...roles[role],
      indices: chance.unique(chance.natural, namesList.length, {
        min: 0,
        max: roles[role].characters.length - 1,
      }),
    }));

    let fields = [] as any[];

    for (let i = 0; i < namesList.length; i++) {
      const separatorLength =
        Math.floor(discordMaxLineLength - namesList[i].length) / 2;
      fields.push({
        name: " ",
        value:
          "```" +
          String(namesList[i])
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

    const embed = new EmbedBuilder().setColor(0x0099ff).addFields(fields);

    await interaction.reply({ embeds: [embed] });
  },
};

const fetchCharacterData = async () => {
  const tankCharsReq = await fetch(
    "https://overfast-api.tekrop.fr/heroes?role=tank&locale=en-us",
  );
  const dmgCharsReq = await fetch(
    "https://overfast-api.tekrop.fr/heroes?role=damage&locale=en-us",
  );
  const supportCharsReq = await fetch(
    "https://overfast-api.tekrop.fr/heroes?role=support&locale=en-us",
  );

  if (tankCharsReq.ok && dmgCharsReq.ok && supportCharsReq.ok) {
    tankCharacters = await tankCharsReq.json();
    damageCharacters = await dmgCharsReq.json();
    supportCharacters = await supportCharsReq.json();
  }
};

const hasDayPassed = () => {
  return lastFetchDate.getTime() + msPerDay < new Date().getTime();
};

export default Roll;
