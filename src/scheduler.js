import cron from "node-cron";
import { EmbedBuilder } from "discord.js";
import { lookup } from "./jsonmanager.js";
import { getSettings } from "./settings.js";

const deliveredSchedules = new Set();

// FIXED: Generates an accurate target date string matching a specific time zone layout
function getTodayDate(timezone = "UTC") {
	const today = new Date();
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: timezone,
		day: "2-digit",
		month: "2-digit"
	}).formatToParts(today);
	
	const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
	return `${values.day}-${values.month}`;
}

function getLocalDateTime(timezone, date = new Date()) {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: timezone,
		day: "2-digit",
		month: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23"
	}).formatToParts(date);
	const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

	return {
		date: `${values.day}-${values.month}`,
		time: `${values.hour}:${values.minute}`
	};
}

function createBirthdayEmbed(birthdays, date) {
	const count = birthdays.length;
	const lines = birthdays.map(({ username, userid }) => {
		const name = username || "Birthday friend";
		return /^\d{17,20}$/.test(userid || "") ? `🎂 <@${userid}>` : `🎂 ${name}`;
	});
	const birthdayFields = [];
	const maxBirthdayFields = 22;
	let omittedBirthdays = 0;
	let fieldLines = [];
	let fieldLength = 0;
	for (const line of lines) {
		if (fieldLines.length && fieldLength + line.length + 1 > 1024) {
			if (birthdayFields.length < maxBirthdayFields) {
				birthdayFields.push({
					name: birthdayFields.length ? "More birthday stars" : count === 1 ? "Today's birthday" : "Today's birthday stars",
					value: fieldLines.join("\n")
				});
			} else {
				omittedBirthdays += fieldLines.length;
			}
			fieldLines = [];
			fieldLength = 0;
		}
		fieldLines.push(line);
		fieldLength += line.length + 1;
	}
	if (fieldLines.length) {
		if (birthdayFields.length < maxBirthdayFields) {
			birthdayFields.push({
				name: birthdayFields.length ? "More birthday stars" : count === 1 ? "Today's birthday" : "Today's birthday stars",
				value: fieldLines.join("\n")
			});
		} else {
			omittedBirthdays += fieldLines.length;
		}
	}
	if (omittedBirthdays) {
		birthdayFields.push({ name: "More birthdays", value: `${omittedBirthdays} additional birthday(s). Use /birthday all to see the full list.` });
	}

	return new EmbedBuilder()
		.setColor(0xffc857)
		.setAuthor({ name: "Birthday Bot • Celebration time" })
		.setTitle(count === 1 ? "🎂 Happy Birthday!" : "🎉 Happy Birthdays!")
		.setDescription(count === 1
			? "Today is all about celebrating one very special person. Make it a great one!"
			: `We're celebrating **${count} birthday stars** today. Join us in wishing them a wonderful day!`)
		.addFields(
			...birthdayFields,
			{ name: "📅 Birthday date", value: date || "Today", inline: true },
			{ name: "🎈 From", value: "Your Birthday Bot", inline: true }
		)
		.setFooter({ text: "Cake, candles, and good wishes for your day ✨" })
		.setTimestamp();
}

export async function sendBirthdayNotifications(client, settings, date = new Date(), birthdaysOverride) {
	if (!settings?.enabled) return 0;

	// Check the current and previous minute so brief event-loop delays do not
	// silently skip the scheduled reminder. The key prevents a second send on
	// the next cron tick in the same process.
	const timezone = settings.timezone || "UTC";
	const currentLocal = getLocalDateTime(timezone, date);
	const previousLocal = getLocalDateTime(timezone, new Date(date.getTime() - 60_000));
	const localDateTime = currentLocal.time === settings.time
		? currentLocal
		: previousLocal.time === settings.time ? previousLocal : null;
	if (!localDateTime) return 0;
	const destinationKey = settings.destination === "channel" ? settings.channelId : "dm";
	const deliveryKey = `${localDateTime.date}:${settings.time}:${destinationKey}`;
	if (deliveredSchedules.has(deliveryKey)) return 0;

	const birthdays = birthdaysOverride ?? lookup(localDateTime.date)?.jsonObject ?? [];
	if (!birthdays.length) return 0;

	let destination;
	if (settings.destination === "channel") {
		if (!settings.channelId) return 0;
		destination = await client.channels.fetch(settings.channelId);
	}

	const birthdayUserIds = [...new Set(birthdays
		.map(({ userid }) => userid)
		.filter((id) => /^\d{17,20}$/.test(id || "")))];
	const message = { embeds: [createBirthdayEmbed(birthdays, localDateTime.date)] };

	if (settings.destination === "dm") {
		for (const userId of birthdayUserIds) {
			try {
				const user = await client.users.fetch(userId);
				await user.send(message);
			} catch (err) {
				console.error(`Could not send birthday DM to user ${userId}:`, err);
			}
		}
	} else if (destination) {
		await destination.send({
			content: birthdayUserIds.map((userId) => `<@${userId}>`).join(" ") || undefined,
			embeds: message.embeds
		});
	}
	deliveredSchedules.add(deliveryKey);

	return birthdays.length;
}

export function startScheduler(
	client,
	schedule = "* * * * *",
	nowProvider = () => new Date(),
	settingsProvider = getSettings
) {
	return cron.schedule(schedule, async () => {
		try {
			const sent = await sendBirthdayNotifications(client, settingsProvider(), nowProvider());
			if (sent) console.log(`Sent ${sent} birthday notification(s)`);
		} catch (error) {
			console.error("Could not send birthday notifications:", error);
		}
	});
}

// FIXED: No longer hard-coded to server host date. Reads settings to verify correct time zone calendar date.
export function runBirthdayJob(date, channel) {
	const settings = getSettings();
	const targetedDate = date ?? getTodayDate(settings?.timezone || "UTC");
	const birthdays = lookup(targetedDate);

	console.log(`Running manual birthday lookup for ${targetedDate}:`, birthdays);

	if (!birthdays?.jsonObject?.length || !channel) {
		return birthdays;
	}

	const users = birthdays.jsonObject;
	const birthdayUserIds = [...new Set(users
		.map(({ userid }) => userid)
		.filter((id) => /^\d{17,20}$/.test(id || "")))];
	const mentions = birthdayUserIds.map((userId) => `<@${userId}>`).join(" ");

	channel.send({
		content: mentions || undefined,
		embeds: [createBirthdayEmbed(users, targetedDate)]
	}).catch((err) => console.error("Could not send birthday message:", err));

	return birthdays;
}
