import { EmbedBuilder } from "discord.js";
import {
	addAccessUser,
	getAccessUsers,
	hasAccess,
	isOwner,
	removeAccessUser
} from "./accessmanager.js";
import { addBirthday, listAllBirthdays, lookup, removebirthday } from "./jsonmanager.js";
import { createSettingsPanel, getSettings } from "./settings.js";

async function replyWithLines(interaction, heading, lines) {
	const chunks = [];
	let chunk = "";
	for (const line of [heading, ...lines]) {
		const next = chunk ? `${chunk}\n${line}` : line;
		if (next.length > 1800 && chunk) {
			chunks.push(chunk);
			chunk = line;
		} else {
			chunk = next;
		}
	}
	if (chunk) chunks.push(chunk);
	await interaction.reply({ content: chunks[0], ephemeral: true });
	for (const extra of chunks.slice(1)) await interaction.followUp({ content: extra, ephemeral: true });
}

function getDateInTimezone(timezone) {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit"
	}).formatToParts(new Date());
	const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
	return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
}

function daysUntilBirthday(date, today) {
	const [day, month] = date.split("-").map(Number);
	let targetYear = today.year;
	if (month < today.month || (month === today.month && day < today.day)) targetYear++;
	let targetTimestamp = Date.UTC(targetYear, month - 1, day);
	while (new Date(targetTimestamp).getUTCMonth() !== month - 1) {
		targetTimestamp = Date.UTC(++targetYear, month - 1, day);
	}
	const todayTimestamp = Date.UTC(today.year, today.month - 1, today.day);
	return Math.round((targetTimestamp - todayTimestamp) / 86_400_000);
}

async function handleAccessCommand(interaction) {
	const subcommand = interaction.options.getSubcommand();
	if (subcommand !== "list" && !isOwner(interaction.user.id)) {
		await interaction.reply({ content: "Only the configured bot owner can change the access list.", ephemeral: true });
		return;
	}

	if (subcommand === "list") {
		const users = getAccessUsers();
		await replyWithLines(
			interaction,
			"Users with access:",
			users.length ? users.map((userId) => `• <@${userId}> — ${userId}`) : ["No users are configured."]
		);
		return;
	}

	const user = interaction.options.getUser("user");
	const users = subcommand === "add" ? addAccessUser(user.id) : removeAccessUser(user.id);
	const result = subcommand === "add" ? "added to" : "removed from";
	await interaction.reply({
		content: `${user.username} was ${result} the access list. ${users.length} user(s) currently have access.`,
		ephemeral: true
	});
}

async function handleBirthdayCommand(interaction) {
	const subcommand = interaction.options.getSubcommand();

	switch (subcommand) {
		case "add": {
			const date = interaction.options.getString("date");
			const user = interaction.options.getUser("user");
			try {
				addBirthday(date, user.id, interaction.user.id, user.username);
				await interaction.reply({ content: `Added birthday for ${user.username} on ${date}`, ephemeral: true });
			} catch (error) {
				console.error("Error adding birthday:", error);
				await interaction.reply({ content: error.message, ephemeral: true });
			}
			return;
		}
		case "remove": {
			const date = interaction.options.getString("date");
			const user = interaction.options.getUser("user");
			try {
				removebirthday(date, user.id, user.username);
				await interaction.reply({ content: `Removed birthday for ${user.username} on ${date}`, ephemeral: true });
			} catch (error) {
				console.error("Error removing birthday:", error);
				await interaction.reply({ content: error.message, ephemeral: true });
			}
			return;
		}
		case "list": {
			const date = interaction.options.getString("date");
			try {
				const birthdays = lookup(date)?.jsonObject ?? [];
				const names = birthdays.length ? birthdays.map(({ username }) => username).join(", ") : "No birthdays found";
				await interaction.reply({ content: `Birthdays for ${date}: ${names}`, ephemeral: true });
			} catch (error) {
				console.error("Error listing birthdays:", error);
				await interaction.reply({ content: error.message, ephemeral: true });
			}
			return;
		}
		case "all": {
			try {
				const birthdays = listAllBirthdays();
				const lines = birthdays.map(({ date, username }) => `• ${date} — ${username || "Unknown user"}`);
				await replyWithLines(interaction, "All registered birthdays:", lines.length ? lines : ["No birthdays found."]);
			} catch (error) {
				console.error("Error listing all birthdays:", error);
				await interaction.reply({ content: "There was an error reading the birthday list.", ephemeral: true });
			}
			return;
		}
		case "next": {
			try {
				const today = getDateInTimezone(getSettings().timezone || "UTC");
				const birthdays = listAllBirthdays()
					.map((birthday) => ({ ...birthday, daysUntil: daysUntilBirthday(birthday.date, today) }))
					.sort((left, right) => left.daysUntil - right.daysUntil);
				if (!birthdays.length) {
					await interaction.reply({ content: "No birthdays are registered yet.", ephemeral: true });
					return;
				}
				const { daysUntil, date } = birthdays[0];
				const timing = daysUntil === 0 ? "today" : daysUntil === 1 ? "tomorrow" : `in ${daysUntil} days`;
				const lines = birthdays.filter((birthday) => birthday.daysUntil === daysUntil)
					.map(({ username }) => `• ${username || "Unknown user"}`);
				await replyWithLines(interaction, `Next birthday — ${date} (${timing}):`, lines);
			} catch (error) {
				console.error("Error finding the next birthday:", error);
				if (!interaction.replied) await interaction.reply({ content: "There was an error reading birthdays.", ephemeral: true });
			}
			return;
		}
		case "upcoming": {
			try {
				const days = interaction.options.getInteger("days") ?? 30;
				const today = getDateInTimezone(getSettings().timezone || "UTC");
				const birthdays = listAllBirthdays()
					.map((birthday) => ({ ...birthday, daysUntil: daysUntilBirthday(birthday.date, today) }))
					.filter(({ daysUntil }) => daysUntil <= days)
					.sort((left, right) => left.daysUntil - right.daysUntil || (left.username || "").localeCompare(right.username || ""));
				const lines = birthdays.map(({ date, username, daysUntil }) => {
					const timing = daysUntil === 0 ? "today" : daysUntil === 1 ? "tomorrow" : `in ${daysUntil} days`;
					return `• ${date} — ${username || "Unknown user"} (${timing})`;
				});
				await replyWithLines(interaction, `Birthdays in the next ${days} days:`, lines.length ? lines : ["No upcoming birthdays in that range."]);
			} catch (error) {
				console.error("Error listing upcoming birthdays:", error);
				await interaction.reply({ content: "There was an error reading upcoming birthdays.", ephemeral: true });
			}
			return;
		}
		case "find": {
			const user = interaction.options.getUser("user");
			try {
				const matches = listAllBirthdays().filter(({ userid }) => userid === user.id);
				const lines = matches.map(({ date }) => `• ${date}`);
				await replyWithLines(interaction, `Birthday for ${user.username}:`, lines.length ? lines : ["No birthday is registered for that user."]);
			} catch (error) {
				console.error("Error finding birthday:", error);
				await interaction.reply({ content: "There was an error looking up that birthday.", ephemeral: true });
			}
		}
	}
}

export async function handleCommandInteraction(interaction, client) {
	if (!interaction.isChatInputCommand()) return false;
	if (!hasAccess(interaction.user.id)) {
		await interaction.reply({ content: "You don't have access to this bot. Ask the bot owner to add your user ID to the access list.", ephemeral: true });
		return true;
	}

	if (interaction.commandName === "access") {
		try {
			await handleAccessCommand(interaction);
		} catch (error) {
			console.error("Could not update access list:", error);
			if (!interaction.replied) await interaction.reply({ content: error.message, ephemeral: true });
		}
		return true;
	}
	if (interaction.commandName === "birthday") {
		await handleBirthdayCommand(interaction);
		return true;
	}
	if (interaction.commandName === "settings") {
		await interaction.reply({ ...createSettingsPanel(getSettings(), interaction.user.id), ephemeral: true });
		return true;
	}
	if (interaction.commandName === "help") {
		const embed = new EmbedBuilder()
			.setColor(0x7289da)
			.setTitle("Birthday Bot help")
			.setDescription("Birthday commands are available to users on the access list.")
			.addFields(
				{ name: "/birthday add", value: "Add or update a birthday." },
				{ name: "/birthday remove", value: "Remove a birthday." },
				{ name: "/birthday list", value: "List birthdays for a date." },
				{ name: "/birthday all", value: "Show all registered birthdays." },
				{ name: "/birthday next", value: "Show the next birthday or birthdays." },
				{ name: "/birthday upcoming", value: "Show birthdays within a chosen range." },
				{ name: "/birthday find", value: "Look up a user's birthday." },
				{ name: "/settings", value: "Configure reminder delivery and schedule." },
				{ name: "/access list", value: "Show users allowed to use the bot." }
			)
			.setFooter({ text: client.user.username, iconURL: client.user.displayAvatarURL() })
			.setTimestamp();
		await interaction.reply({ embeds: [embed], ephemeral: true });
		return true;
	}
	return false;
}
