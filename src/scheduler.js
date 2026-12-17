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

function createBirthdayEmbed(birthdays) {
	const names = birthdays.map(({ username }) => username || "Unknown User");
	const nameList = names.length > 1
		? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
		: names[0];
	const userList = birthdays
		.map(({ username, userid }) => /^\d{17,20}$/.test(userid || "")
			? `- ${username || "Unknown"} (<@${userid}>)`
			: `- ${username || "Unknown"}`)
		.join("\n");

	return new EmbedBuilder()
		.setColor(0xf1c40f)
		.setAuthor({ name: "Birthday reminder" })
		.setTitle("Birthdays today")
		.setDescription(`It's ${nameList}'s birthday(s) today.`)
		.addFields({ name: "Today's users", value: userList.slice(0, 1024) })
		.setFooter({ text: "Birthday Bot" })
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
	const message = { embeds: [createBirthdayEmbed(birthdays)] };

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
		embeds: [createBirthdayEmbed(users)]
	}).catch((err) => console.error("Could not send birthday message:", err));

	return birthdays;
}
