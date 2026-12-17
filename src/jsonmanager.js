import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const dataFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "data");

function birthdayPath(date) {
	if (typeof date !== "string" || !/^\d{2}-\d{2}$/.test(date)) {
		throw new Error("Date must use DD-MM format");
	}
	const [day, month] = date.split("-").map(Number);
	const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) {
		throw new Error("Date must be a valid calendar date in DD-MM format");
	}
	return path.join(dataFolder, `${date}.json`);
}

function readJSON(filePath) {
	return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJSON(filePath, data) {
	const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
	fs.writeFileSync(temporaryPath, `${JSON.stringify(data, null, 2)}\n`);
	fs.renameSync(temporaryPath, filePath);
}

function sameBirthdayPerson(birthday, userid, username) {
	if (birthday.userid === userid) return true;
	if (typeof birthday.userid !== "string" || !birthday.userid.startsWith("import:")) return false;
	return Boolean(username && birthday.username?.trim().toLowerCase() === username.trim().toLowerCase());
}

export function lookup(date) {
	const fullPath = birthdayPath(date);
	if (!fs.existsSync(fullPath)) return undefined;
	const jsonObject = readJSON(fullPath);
	if (!Array.isArray(jsonObject)) throw new Error(`${date}.json must contain a JSON array`);
	return { date, jsonObject };
}

export function listAllBirthdays() {
	const files = fs.readdirSync(dataFolder)
		.filter((filename) => /^\d{2}-\d{2}\.json$/.test(filename))
		.sort((left, right) => {
			const [leftDay, leftMonth] = left.slice(0, 5).split("-").map(Number);
			const [rightDay, rightMonth] = right.slice(0, 5).split("-").map(Number);
			return leftMonth - rightMonth || leftDay - rightDay;
		});

	return files.flatMap((filename) => {
		const date = filename.slice(0, 5);
		const birthdays = lookup(date)?.jsonObject ?? [];
		return birthdays.map((birthday) => ({ date, ...birthday }));
	});
}

export function addBirthday(date, userid, authorid, username) {
	const fullPath = birthdayPath(date);
	const birthdays = fs.existsSync(fullPath) ? readJSON(fullPath) : [];
	if (!Array.isArray(birthdays)) throw new Error(`${date}.json must contain a JSON array`);

	// Validate the destination before removing the user's previous date.
	const birthdayFiles = fs.readdirSync(dataFolder).filter((filename) => /^\d{2}-\d{2}\.json$/.test(filename));
	const updatedFiles = new Map();
	for (const filename of birthdayFiles) {
		const filePath = path.join(dataFolder, filename);
		const existing = readJSON(filePath);
		if (!Array.isArray(existing)) throw new Error(`${filename} must contain a JSON array`);
		const filtered = existing.filter((birthday) => !sameBirthdayPerson(birthday, userid, username));
		if (filtered.length !== existing.length) updatedFiles.set(filePath, filtered);
	}

	const targetBirthdays = (updatedFiles.get(fullPath) ?? birthdays)
		.filter((birthday) => !sameBirthdayPerson(birthday, userid, username));
	targetBirthdays.push({ authorid, userid, username });
	updatedFiles.set(fullPath, targetBirthdays);
	for (const [filePath, data] of updatedFiles) writeJSON(filePath, data);
	return { date, birthdays: targetBirthdays };
}

export function removebirthday(date, userid, username) {
	const fullPath = birthdayPath(date);
	const birthdays = fs.existsSync(fullPath) ? readJSON(fullPath) : [];
	if (!Array.isArray(birthdays)) throw new Error(`${date}.json must contain a JSON array`);
	const updatedBirthdays = birthdays.filter((birthday) => !sameBirthdayPerson(birthday, userid, username));
	writeJSON(fullPath, updatedBirthdays);
	return { date, birthdays: updatedBirthdays };
}
