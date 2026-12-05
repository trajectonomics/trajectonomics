import { expect, test } from "bun:test"
import { testDb } from "./support/d1"

const BASE =
	"insert into submission (id, kind, secret_hash, app, app_version, lang, created_on, expires_on"

test("the migration applies and makes the submission table", () => {
	const { database } = testDb()
	const table = database
		.prepare("select name from sqlite_master where type = 'table' and name = 'submission'")
		.get()
	expect(table).toEqual({ name: "submission" })
	const indexes = database
		.prepare("select name from sqlite_master where type = 'index' order by name")
		.all() as { name: string }[]
	expect(indexes.map((index) => index.name)).toContain("submission_expires")
	expect(indexes.map((index) => index.name)).toContain("submission_owner")
})

test("a feedback row cannot hold a masked text or an image", () => {
	const { database } = testDb()
	expect(() =>
		database
			.prepare(
				`${BASE}, message, masked_text) values ('a', 'feedback', 'h', 'openjot', '1.0.0', ` +
					"'en', '2026-12-03', '2027-05-31', 'hello', 'masked')",
			)
			.run(),
	).toThrow()
	expect(() =>
		database
			.prepare(
				`${BASE}, message, image_key) values ('b', 'feedback', 'h', 'openjot', '1.0.0', ` +
					"'en', '2026-12-03', '2027-05-31', 'hello', 'donation/x.jpg')",
			)
			.run(),
	).toThrow()
})

test("a donation row needs a chosen bank, a guessed bank and a mask version", () => {
	const { database } = testDb()
	expect(() =>
		database
			.prepare(
				`${BASE}, mask_version, guessed_bank, chosen_bank, masked_text) values ` +
					"('c', 'donation', 'h', 'openjot', '1.0.0', 'en', '2026-12-03', '2027-05-31', 1, " +
					"'kbank', null, 'masked')",
			)
			.run(),
	).toThrow()
	expect(() =>
		database
			.prepare(
				`${BASE}, mask_version, guessed_bank, masked_text) values ` +
					"('d', 'donation', 'h', 'openjot', '1.0.0', 'en', '2026-12-03', '2027-05-31', 1, " +
					"'kbank', 'masked')",
			)
			.run(),
	).toThrow()
})

test("the schema holds dates, never a time of day", () => {
	const { database } = testDb()
	const columns = database.prepare("pragma table_info(submission)").all() as { name: string }[]
	const names = columns.map((column) => column.name)
	expect(names).toContain("created_on")
	expect(names).toContain("expires_on")
	expect(names.filter((name) => name.endsWith("_at"))).toEqual([])
	expect(names).not.toContain("time")
})
