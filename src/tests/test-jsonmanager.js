import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { addBirthday, lookup } from "../jsonmanager.js";

const date = "02-02";
const filePath = path.join("./src/data", `${date}.json`);
const firstBirthdayDate = "03-03";
const secondBirthdayDate = "04-04";
const firstBirthdayPath = path.join("./src/data", `${firstBirthdayDate}.json`);
const secondBirthdayPath = path.join("./src/data", `${secondBirthdayDate}.json`);
const pathsToRestore = [filePath, firstBirthdayPath, secondBirthdayPath];
const originalFiles = new Map(pathsToRestore.map((file) => [
	file,
	fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null
]));

try {
	const created = addBirthday(date, "user-1", ["author-1"], "User One");
	assert.deepStrictEqual(created.birthdays, [
		{ authorid: ["author-1"], userid: "user-1", username: "User One" }
	]);

	const updated = addBirthday(date, "user-2", ["author-2"], "User Two");
	assert.equal(updated.birthdays.length, 2);
	assert.deepStrictEqual(lookup(date), { date, jsonObject: updated.birthdays });

	addBirthday(firstBirthdayDate, "unique-user", ["author-1"], "Unique User");
	const moved = addBirthday(secondBirthdayDate, "unique-user", ["author-2"], "Unique User");
	assert.deepStrictEqual(moved.birthdays, [
		{ authorid: ["author-2"], userid: "unique-user", username: "Unique User" }
	]);
	assert.deepStrictEqual(lookup(firstBirthdayDate).jsonObject, []);

	console.log("JSON manager tests passed");
} finally {
	for (const [file, originalContent] of originalFiles) {
		if (originalContent === null) fs.rmSync(file, { force: true });
		else fs.writeFileSync(file, originalContent);
	}
}
