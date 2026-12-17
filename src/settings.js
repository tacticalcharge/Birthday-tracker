import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
	ActionRowBuilder,
	ChannelSelectMenuBuilder,
	ChannelType,
	EmbedBuilder,
	ModalBuilder,
	PermissionFlagsBits,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle
} from "discord.js";
import { hasAccess } from "./accessmanager.js";

const settingsPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "data", "settings.json");
const editableKeys = new Set(["enabled", "destination", "channelId", "time", "timezone"]);

export const defaultSettings = {
	enabled: false,
	destination: "channel",
	channelId: null,
	time: "12:00",
	timezone: "UTC"
};

function readSettings() {
	if (!fs.existsSync(settingsPath)) return { ...defaultSettings };
	const storedSettings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
	if (!storedSettings || typeof storedSettings !== "object" || Array.isArray(storedSettings)) {
		throw new Error("settings.json must contain a settings object");
	}
	if (typeof storedSettings.enabled === "boolean") return { ...defaultSettings, ...storedSettings };
	const legacySettings = Object.values(storedSettings)[0];
	return { ...defaultSettings, ...(legacySettings ?? {}) };
}

function writeSettings(settings) {
	const temporaryPath = `${settingsPath}.${process.pid}.${randomUUID()}.tmp`;
	fs.writeFileSync(temporaryPath, `${JSON.stringify(settings, null, 2)}\n`);
	fs.renameSync(temporaryPath, settingsPath);
}

export function getSettings() {
	return readSettings();
}

export function getAllSettings() {
	return { global: getSettings() };
}

export function updateSettings(updates) {
	for (const key of Object.keys(updates)) {
		if (!editableKeys.has(key)) throw new Error(`Unknown setting: ${key}`);
	}
	if ("enabled" in updates && typeof updates.enabled !== "boolean") throw new Error("Enabled must be true or false");
	if ("destination" in updates && !["channel", "dm"].includes(updates.destination)) {
		throw new Error("Delivery destination must be channel or dm");
	}
	if ("channelId" in updates && updates.channelId !== null && typeof updates.channelId !== "string") {
		throw new Error("Channel ID must be a string or null");
	}
	if ("time" in updates) validateTime(updates.time);
	if ("timezone" in updates) validateTimezone(updates.timezone);

	const settings = { ...readSettings(), ...updates };
	writeSettings(settings);
	return settings;
}

export function validateTime(time) {
	if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
		throw new Error("Time must use 24-hour HH:mm format, for example 18:30");
	}
}

export function validateTimezone(timezone) {
	if (typeof timezone !== "string" || !timezone.trim()) throw new Error("Enter an IANA timezone, for example Europe/Oslo");
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
	} catch {
		throw new Error(`Unknown timezone: ${timezone}`);
	}
}

function createSettingsEmbed(settings) {
	const destination = settings.destination === "dm"
		? "Direct messages"
		: settings.channelId ? `<#${settings.channelId}>` : "No channel selected";

	return new EmbedBuilder()
		.setColor(settings.enabled ? 0x2ecc71 : 0x95a5a6)
		.setAuthor({ name: "Birthday Bot | Global settings" })
		.setTitle("Notification control panel")
		.setDescription("Manage how and when birthday reminders are delivered.")
		.addFields(
			{ name: "Status", value: settings.enabled ? "Enabled" : "Disabled", inline: true },
			{ name: "Delivery", value: destination, inline: true },
			{ name: "Schedule", value: `${settings.time}\n${settings.timezone}`, inline: true }
		)
		.setFooter({ text: "Select an option below to make a change." });
}

export function createSettingsPanel(settings, userId) {
	const menu = new StringSelectMenuBuilder()
		.setCustomId(`birthday-settings-menu:${userId}`)
		.setPlaceholder("Change a setting")
		.addOptions(
			{ label: "Post birthdays in a channel", value: "channel", description: "Choose the destination channel" },
			{ label: "Send birthdays by direct message", value: "dm", description: "DM each birthday user" },
			{ label: "Set delivery time", value: "time", description: "Use 24-hour HH:mm format" },
			{ label: "Set timezone", value: "timezone", description: "Use an IANA timezone" },
			{
				label: settings.enabled ? "Disable birthday notifications" : "Enable birthday notifications",
				value: "toggle",
				description: settings.enabled ? "Stop scheduled birthday messages" : "Start scheduled birthday messages"
			}
		);

	return {
		embeds: [createSettingsEmbed(settings)],
		components: [new ActionRowBuilder().addComponents(menu)]
	};
}

function createChannelPicker(userId) {
	const picker = new ChannelSelectMenuBuilder()
		.setCustomId(`birthday-settings-channel:${userId}`)
		.setPlaceholder("Select a text channel")
		.setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
		.setMinValues(1)
		.setMaxValues(1);

	return [new ActionRowBuilder().addComponents(picker)];
}

function createSettingsModal(type, userId, currentValue) {
	const isTime = type === "time";
	const input = new TextInputBuilder()
		.setCustomId("value")
		.setLabel(isTime ? "Daily time (HH:mm)" : "Timezone")
		.setStyle(TextInputStyle.Short)
		.setValue(currentValue)
		.setRequired(true);

	return new ModalBuilder()
		.setCustomId(`birthday-settings-modal:${type}:${userId}`)
		.setTitle(isTime ? "Set delivery time" : "Set timezone")
		.addComponents(new ActionRowBuilder().addComponents(input));
}

function rejectPanelOwner(interaction, ownerId) {
	return ownerId !== interaction.user.id;
}

export async function handleSettingsInteraction(interaction, client) {
	if (interaction.isStringSelectMenu() && interaction.customId.startsWith("birthday-settings-menu:")) {
		const ownerId = interaction.customId.split(":")[1];
		if (rejectPanelOwner(interaction, ownerId)) {
			await interaction.reply({ content: "This settings panel belongs to another user.", ephemeral: true });
			return true;
		}
		if (!hasAccess(interaction.user.id)) {
			await interaction.reply({ content: "You don't have access to this bot.", ephemeral: true });
			return true;
		}

		const action = interaction.values[0];
		const settings = getSettings();
		if (action === "channel") {
			if (!interaction.guildId) {
				await interaction.reply({ content: "Open /settings in a server to choose a channel.", ephemeral: true });
				return true;
			}
			await interaction.update({
				content: "Select a channel where the bot can view, send messages, and embed links.",
				embeds: [],
				components: createChannelPicker(interaction.user.id)
			});
			return true;
		}
		if (action === "time" || action === "timezone") {
			await interaction.showModal(createSettingsModal(action, interaction.user.id, settings[action]));
			return true;
		}
		if (action !== "dm" && action !== "toggle") {
			await interaction.reply({ content: "That settings option is no longer available. Run /settings again.", ephemeral: true });
			return true;
		}

		const updated = action === "dm"
			? updateSettings({ destination: "dm", channelId: null, enabled: true })
			: updateSettings({ enabled: !settings.enabled });
		const content = action === "dm"
			? "Direct-message delivery enabled."
			: updated.enabled ? "Birthday notifications enabled." : "Birthday notifications disabled.";
		await interaction.update({ ...createSettingsPanel(updated, interaction.user.id), content });
		return true;
	}

	if (interaction.isChannelSelectMenu() && interaction.customId.startsWith("birthday-settings-channel:")) {
		const ownerId = interaction.customId.split(":")[1];
		if (rejectPanelOwner(interaction, ownerId)) {
			await interaction.reply({ content: "This settings panel belongs to another user.", ephemeral: true });
			return true;
		}
		if (!hasAccess(interaction.user.id) || !interaction.guildId) {
			await interaction.reply({ content: "You don't have access to choose a server channel.", ephemeral: true });
			return true;
		}

		const channel = interaction.channels.first();
		const requiredPermissions = [
			PermissionFlagsBits.ViewChannel,
			PermissionFlagsBits.SendMessages,
			PermissionFlagsBits.EmbedLinks
		];
		const permissions = channel?.permissionsFor(client.user);
		if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type) ||
			!permissions?.has(requiredPermissions)) {
			await interaction.reply({
				content: "The bot must be installed in that server and have View Channel, Send Messages, and Embed Links permissions there.",
				ephemeral: true
			});
			return true;
		}

		const updated = updateSettings({ destination: "channel", channelId: channel.id });
		await interaction.update({ ...createSettingsPanel(updated, interaction.user.id), content: "Channel delivery saved." });
		return true;
	}

	if (interaction.isModalSubmit() && interaction.customId.startsWith("birthday-settings-modal:")) {
		const [, type, ownerId] = interaction.customId.split(":");
		if (rejectPanelOwner(interaction, ownerId)) {
			await interaction.reply({ content: "This settings panel belongs to another user.", ephemeral: true });
			return true;
		}
		if (!hasAccess(interaction.user.id)) {
			await interaction.reply({ content: "You don't have access to this bot.", ephemeral: true });
			return true;
		}
		if (!["time", "timezone"].includes(type)) {
			await interaction.reply({ content: "That settings form has expired. Run /settings again.", ephemeral: true });
			return true;
		}

		try {
			const value = interaction.fields.getTextInputValue("value");
			if (type === "time") validateTime(value);
			else validateTimezone(value);
			const updated = updateSettings({ [type]: value });
			const response = {
				...createSettingsPanel(updated, interaction.user.id),
				content: `${type === "time" ? "Delivery time" : "Timezone"} saved.`
			};
			if (interaction.isFromMessage?.() && interaction.isFromMessage() && typeof interaction.update === "function") {
				await interaction.update(response);
			} else {
				await interaction.reply({ ...response, ephemeral: true });
			}
		} catch (error) {
			await interaction.reply({ content: error.message, ephemeral: true });
		}
		return true;
	}

	return false;
}
