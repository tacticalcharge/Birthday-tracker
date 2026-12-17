import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const accessPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "data", "access.json");
const snowflakePattern = /^\d{17,20}$/;

function readAccessUsers() {
	if (!fs.existsSync(accessPath)) return [];
	const users = JSON.parse(fs.readFileSync(accessPath, "utf8"));
	if (!Array.isArray(users) || users.some((id) => typeof id !== "string" || !snowflakePattern.test(id))) {
		throw new Error("src/data/access.json must contain an array of Discord user IDs");
	}
	return users;
}

function writeAccessUsers(users) {
	const temporaryPath = `${accessPath}.${process.pid}.${randomUUID()}.tmp`;
	fs.writeFileSync(temporaryPath, `${JSON.stringify(users, null, 2)}\n`);
	fs.renameSync(temporaryPath, accessPath);
}

export function getAccessUsers() {
	const ownerId = process.env.OWNER_ID;
	return [...new Set([...(ownerId && snowflakePattern.test(ownerId) ? [ownerId] : []), ...readAccessUsers()])];
}

export function hasAccess(userId) {
	return getAccessUsers().includes(userId);
}

export function isOwner(userId) {
	return Boolean(process.env.OWNER_ID && userId === process.env.OWNER_ID);
}

export function addAccessUser(userId) {
	if (typeof userId !== "string" || !snowflakePattern.test(userId)) {
		throw new Error("A valid Discord user ID is required");
	}
	const users = readAccessUsers();
	if (!users.includes(userId) && userId !== process.env.OWNER_ID) {
		writeAccessUsers([...users, userId]);
	}
	return getAccessUsers();
}

export function removeAccessUser(userId) {
	if (userId === process.env.OWNER_ID) throw new Error("The configured owner cannot be removed from access");
	const users = readAccessUsers().filter((id) => id !== userId);
	writeAccessUsers(users);
	return getAccessUsers();
}
