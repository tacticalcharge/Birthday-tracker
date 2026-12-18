import {
	ApplicationIntegrationType,
	InteractionContextType,
	REST,
	Routes,
	SlashCommandBuilder
} from "discord.js";
import "dotenv/config";
import { fileURLToPath } from "node:url";

export const commands = [
	new SlashCommandBuilder()
		.setName("birthday")
		.setDescription("Manage birthdays")
		.setIntegrationTypes([
			ApplicationIntegrationType.GuildInstall,
			ApplicationIntegrationType.UserInstall
		])
		.setContexts([
			InteractionContextType.Guild,
			InteractionContextType.BotDM,
			InteractionContextType.PrivateChannel
		])
		.addSubcommand((subcommand) => subcommand
				.setName("add")
				.setDescription("Add a birthday")
				.addStringOption((option) =>
					option.setName("date")
						.setDescription("The date of the birthday in DD-MM format")
						.setMinLength(5)
						.setMaxLength(5)
						.setRequired(true))
				.addUserOption((option) =>
					option.setName("user")
						.setDescription("The user whose birthday is being added")
						.setRequired(true)))
		.addSubcommand((subcommand) => subcommand
				.setName("remove")
				.setDescription("Remove a birthday")
				.addStringOption((option) => option
					.setName("date")
					.setDescription("The date of the birthday in DD-MM format")
					.setMinLength(5)
					.setMaxLength(5)
					.setRequired(true))
				.addUserOption((option) =>
					option.setName("user")
						.setDescription("The user whose birthday is being removed")
						.setRequired(true)))
		.addSubcommand((subcommand) => subcommand
				.setName("list")
				.setDescription("List all birthdays for a given date")
				.addStringOption((option) =>
					option.setName("date")
						.setDescription("The date to list birthdays for in DD-MM format")
						.setMinLength(5)
						.setMaxLength(5)
						.setRequired(true)))
		.addSubcommand((subcommand) => subcommand
			.setName("all")
			.setDescription("Show every registered birthday"))
		.addSubcommand((subcommand) => subcommand
			.setName("next")
			.setDescription("Show the next birthday or birthdays"))
		.addSubcommand((subcommand) => subcommand
			.setName("upcoming")
			.setDescription("Show birthdays coming up in the selected number of days")
			.addIntegerOption((option) => option
				.setName("days")
				.setDescription("How many days ahead to check (1–365; defaults to 30)")
				.setMinValue(1)
				.setMaxValue(365)
				.setRequired(false)))
		.addSubcommand((subcommand) => subcommand
			.setName("find")
			.setDescription("Find a user's registered birthday")
			.addUserOption((option) => option
				.setName("user")
				.setDescription("The user to look up")
				.setRequired(true))),
	new SlashCommandBuilder()
		.setName("access")
		.setDescription("Manage users who can use this bot")
		.setIntegrationTypes([
			ApplicationIntegrationType.GuildInstall,
			ApplicationIntegrationType.UserInstall
		])
		.setContexts([
			InteractionContextType.Guild,
			InteractionContextType.BotDM,
			InteractionContextType.PrivateChannel
		])
		.addSubcommand((subcommand) => subcommand
			.setName("list")
			.setDescription("List users who can use the bot"))
		.addSubcommand((subcommand) => subcommand
			.setName("add")
			.setDescription("Allow a user to use the bot (owner only)")
			.addUserOption((option) => option
				.setName("user")
				.setDescription("The user to allow")
				.setRequired(true)))
		.addSubcommand((subcommand) => subcommand
			.setName("remove")
			.setDescription("Remove a user's access (owner only)")
			.addUserOption((option) => option
				.setName("user")
				.setDescription("The user to remove")
				.setRequired(true))),
	new SlashCommandBuilder()
		.setName("settings")
		.setDescription("Configure birthday notifications")
		.setIntegrationTypes([
			ApplicationIntegrationType.GuildInstall,
			ApplicationIntegrationType.UserInstall
		])
		.setContexts([
			InteractionContextType.Guild,
			InteractionContextType.BotDM,
			InteractionContextType.PrivateChannel
		]),
	new SlashCommandBuilder()
		.setName("help")
		.setDescription("Get help with the bot commands")
		.setIntegrationTypes([
			ApplicationIntegrationType.GuildInstall,
			ApplicationIntegrationType.UserInstall
		])
		.setContexts([
			InteractionContextType.Guild,
			InteractionContextType.BotDM,
			InteractionContextType.PrivateChannel
		])
];

export async function registerCommands() {
	if (!commands.length) {
		console.log("No interaction commands to register");
		return [];
	}

	const { TOKEN, CLIENT_ID } = process.env;

	if (!TOKEN || !CLIENT_ID) {
		throw new Error("TOKEN and CLIENT_ID must be configured");
	}

	const rest = new REST({ version: "10" }).setToken(TOKEN);
	const registeredCommands = await rest.put(
		Routes.applicationCommands(CLIENT_ID),
		{ body: commands.map((command) => command.toJSON()) }
	);

	console.log(`Registered ${registeredCommands.length} interaction command(s)`);
	return registeredCommands;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	registerCommands().catch((error) => {
		console.error("Could not register interaction commands:", error);
		process.exitCode = 1;
	});
}
