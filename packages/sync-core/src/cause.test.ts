import { describe, expect, test } from "bun:test"
import {
	add,
	buildLog,
	genesis,
	keyChange,
	leave,
	remove,
	rotate,
	setRole,
} from "../scripts/vectors/log-builder"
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
		const claim = { pusher: "acc-ana", previousAuthor: "acc-cam", previousHeadN: 2, newHeadN: 3 }
		expect(checkCause({ ...claim, cause: 3 }, broken)).toBe(false)
		expect(checkCause({ ...claim, cause: "restore" }, broken)).toBe(false)
	})

	test("the remove of cam is a valid cause on the honest log", () => {
		expect(
			checkCause(
				{ cause: 3, pusher: "acc-ana", previousAuthor: "acc-cam", previousHeadN: 2, newHeadN: 3 },
				entries,
			),
		).toBe(true)
	})
})

describe("checkCause refuses a cause whose previous change is not older than the entry", () => {
	test("the previous change signed at the entry's own head, or later, is refused", () => {
		const claim = { cause: 3, pusher: "acc-ana", previousAuthor: "acc-cam", newHeadN: 3 }
		expect(checkCause({ ...claim, previousHeadN: 3 }, entries)).toBe(false)
		expect(checkCause({ ...claim, previousHeadN: 4 }, entries)).toBe(false)
	})

	test("a previous head that is not a safe integer is refused", () => {
		const claim = { cause: 3, pusher: "acc-ana", previousAuthor: "acc-cam", newHeadN: 3 }
		expect(checkCause({ ...claim, previousHeadN: 1.5 }, entries)).toBe(false)
	})
})

describe("a demoted admin's old cause", () => {
	const demoted = buildLog([
		genesis("ana"),
		add("ana", "al", "admin", "all", 1),
		add("ana", "cam", "reader", "all", 1),
		remove("al", "cam", 2),
		setRole("ana", "al", "writer", 3),
	])
	const claim = {
		cause: 3,
		pusher: "acc-al",
		previousAuthor: "acc-cam",
		previousHeadN: 2,
		newHeadN: 3,
	}

	test("the remove al wrote as an admin is a valid cause while al is still an admin", () => {
		expect(checkCause(claim, demoted.slice(0, 4))).toBe(true)
	})

	test("the same cause is refused once al is a writer at the head", () => {
		expect(checkCause(claim, demoted)).toBe(false)
	})
})

describe("a key-change cause", () => {
	const keys = buildLog([
		genesis("ana"),
		add("ana", "bo", "writer", "all", 1),
		keyChange("ana", "bo", "bo2", 1),
	])

	test("the member whose keys changed may re-sign its own records", () => {
		const claim = {
			cause: 2,
			pusher: "acc-bo",
			previousAuthor: "acc-bo",
			previousHeadN: 1,
			newHeadN: 2,
		}
		expect(checkCause(claim, keys)).toBe(true)
	})

	test("another member may not name it, even as the record's previous author", () => {
		const claim = {
			cause: 2,
			pusher: "acc-ana",
			previousAuthor: "acc-bo",
			previousHeadN: 1,
			newHeadN: 2,
		}
		expect(checkCause(claim, keys)).toBe(false)
	})

	test("a member who holds no writing role at the head may not re-sign", () => {
		const readerKeys = buildLog([
			genesis("ana"),
			add("ana", "bo", "reader", "all", 1),
			keyChange("ana", "bo", "bo2", 1),
		])
		const claim = {
			cause: 2,
			pusher: "acc-bo",
			previousAuthor: "acc-bo",
			previousHeadN: 1,
			newHeadN: 2,
		}
		expect(checkCause(claim, readerKeys)).toBe(false)
	})
})

describe("a rotate's cause", () => {
	const leaves = buildLog([
		genesis("ana"),
		add("ana", "bo", "writer", "all", 1),
		leave("bo", 1),
		add("ana", "cam", "writer", "all", 1),
		leave("cam", 1),
		rotate("ana", 2),
	])

	test("every member who left since the last epoch is a valid concern, with entries between", () => {
		expect(
			checkCause(
				{ cause: 5, pusher: "acc-ana", previousAuthor: "acc-bo", previousHeadN: 4, newHeadN: 5 },
				leaves,
			),
		).toBe(true)
		expect(
			checkCause(
				{ cause: 5, pusher: "acc-ana", previousAuthor: "acc-cam", previousHeadN: 4, newHeadN: 5 },
				leaves,
			),
		).toBe(true)
	})

	test("a member who never left is no concern of the rotate", () => {
		const claim = {
			cause: 5,
			pusher: "acc-ana",
			previousAuthor: "acc-dee",
			previousHeadN: 4,
			newHeadN: 5,
		}
		expect(checkCause(claim, leaves)).toBe(false)
	})

	test("a leaver stays a concern when a remove of someone else starts the epoch first", () => {
		const removeFirst = buildLog([
			genesis("ana"),
			add("ana", "bo", "writer", "all", 1),
			add("ana", "cam", "writer", "all", 1),
			leave("bo", 1),
			remove("ana", "cam", 2),
		])
		const forBo = {
			cause: 4,
			pusher: "acc-ana",
			previousAuthor: "acc-bo",
			previousHeadN: 2,
			newHeadN: 4,
		}
		expect(checkCause(forBo, removeFirst)).toBe(true)
		const forCam = { ...forBo, previousAuthor: "acc-cam" }
		expect(checkCause(forCam, removeFirst)).toBe(true)
	})
})
