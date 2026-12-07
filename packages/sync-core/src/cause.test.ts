import { describe, expect, test } from "bun:test"
import { add, buildLog, genesis, remove } from "../scripts/vectors/log-builder"
import { checkCause, type LogEntry } from "./index"

const entries = buildLog([
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "reader", "all", 1),
	remove("ana", "cam", 2),
])

describe("checkCause on a log that does not replay", () => {
	test("no cause is valid, not even a restore, when the log itself is broken", () => {
		const broken = [entries[0] as LogEntry, entries[2] as LogEntry]
		expect(checkCause({ cause: 3, pusher: "acc-ana", previousAuthor: "acc-cam" }, broken)).toBe(
			false,
		)
		expect(
			checkCause({ cause: "restore", pusher: "acc-ana", previousAuthor: "acc-bo" }, broken),
		).toBe(false)
	})

	test("the remove of cam is a valid cause on the honest log", () => {
		expect(checkCause({ cause: 3, pusher: "acc-ana", previousAuthor: "acc-cam" }, entries)).toBe(
			true,
		)
	})
})
