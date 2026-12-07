import { describe, expect, test } from "bun:test"
import { add, buildLog, genesis, keyChange, remove } from "../scripts/vectors/log-builder"
import { checkCause } from "./index"

const keys = buildLog([
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	keyChange("ana", "bo", "bo2", 1),
])

const removed = buildLog([
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "reader", "all", 1),
	remove("ana", "cam", 2),
])

describe("a re-sign's new head is no older than its entry", () => {
	test("a writer whose key changed cannot re-sign at a head older than the key change", () => {
		const replayed = { cause: 2, pusher: "acc-bo", previousAuthor: "acc-bo", previousHeadN: 1 }
		expect(checkCause({ ...replayed, newHeadN: 1 }, keys)).toBe(false)
		expect(checkCause({ ...replayed, newHeadN: 0 }, keys)).toBe(false)
	})

	test("the same writer re-signs at the key change's own head, but not at a head that doesn't exist", () => {
		const resign = { cause: 2, pusher: "acc-bo", previousAuthor: "acc-bo", previousHeadN: 1 }
		expect(checkCause({ ...resign, newHeadN: 2 }, keys)).toBe(true)
		expect(checkCause({ ...resign, newHeadN: 3 }, keys)).toBe(false)
	})

	test("a remove's cause is refused when the new change is signed before the remove", () => {
		const claim = { cause: 3, pusher: "acc-ana", previousAuthor: "acc-cam", previousHeadN: 2 }
		expect(checkCause({ ...claim, newHeadN: 2 }, removed)).toBe(false)
		expect(checkCause({ ...claim, newHeadN: 3 }, removed)).toBe(true)
	})

	test("a new head that is not a safe integer is refused", () => {
		const claim = { cause: 3, pusher: "acc-ana", previousAuthor: "acc-cam", previousHeadN: 2 }
		expect(checkCause({ ...claim, newHeadN: 3.5 }, removed)).toBe(false)
		expect(checkCause({ ...claim, newHeadN: Number.NaN }, removed)).toBe(false)
	})

	test("a restore names no entry, so its new head is not checked", () => {
		const restore = { cause: "restore" as const, pusher: "acc-ana", previousAuthor: "acc-bo" }
		expect(checkCause({ ...restore, previousHeadN: 0, newHeadN: 0 }, keys)).toBe(true)
	})
})

describe("a key-change that keeps the same signing key opens no re-sign exemption", () => {
	const sameKeys = buildLog([
		genesis("ana"),
		add("ana", "bo", "admin", "all", 1),
		add("ana", "cam", "writer", "all", 1),
		keyChange("bo", "cam", "cam", 1),
	])

	test("cam cannot skip the hold after an admin's no-op key-change", () => {
		const claim = {
			cause: 3,
			pusher: "acc-cam",
			previousAuthor: "acc-cam",
			previousHeadN: 2,
			newHeadN: 3,
		}
		expect(checkCause(claim, sameKeys)).toBe(false)
	})
})
