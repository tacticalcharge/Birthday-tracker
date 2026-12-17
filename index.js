import { Client, GatewayIntentBits } from "discord.js";
import "dotenv/config";
import { handleCommandInteraction } from "./src/commands.js";
import { registerCommands } from "./src/commandregister.js";
import { handleSettingsInteraction } from "./src/settings.js";
import { startScheduler } from "./src/scheduler.js";

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once("clientReady", () => {
	console.log(`Logged in as ${client.user.tag}`);
	console.log(`Client ID: ${client.user.id}`);
	registerCommands().catch((error) => console.error("Could not register interaction commands:", error));
	startScheduler(client);
});

client.on("interactionCreate", async (interaction) => {
	try {
		if (await handleSettingsInteraction(interaction, client)) return;
		await handleCommandInteraction(interaction, client);
	} catch (error) {
		console.error("Could not handle interaction:", error);
		if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
			await interaction.reply({ content: "Something went wrong while handling that interaction.", ephemeral: true });
		}
	}
});

client.login(process.env.TOKEN);