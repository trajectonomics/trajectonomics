import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import type { Incoming } from "./index"
import { shouldHold } from "./index"

const kinds = (author: string, kind: Incoming["kind"], count: number): Incoming[] =>
	Array.from({ length: count }, () => ({ author, kind }))

const changes = (author: string, count: number, cause?: Incoming["cause"]): Incoming[] =>
	Array.from({ length: count }, () => ({
		author,
		kind: "delete" as const,
		...(cause === undefined ? {} : { cause }),
	}))

describe("the mass-change hold (ADR 0002, decision 4)", () => {
	test("holds an author who deletes more than 500 records in one pull", () => {
		const pull = { heldRecordCount: 100_000, firstPull: false }
		expect(shouldHold({ ...pull, incoming: changes("somchai-phone", 500) })).toEqual([])
		expect(shouldHold({ ...pull, incoming: changes("somchai-phone", 501) })).toEqual([
			"somchai-phone",
		])
	})

	test("holds an author who changes more than 20% of a small space", () => {
		const pull = { heldRecordCount: 100, firstPull: false }
		expect(shouldHold({ ...pull, incoming: changes("phone", 20) })).toEqual([])
		expect(shouldHold({ ...pull, incoming: changes("phone", 21) })).toEqual(["phone"])
	})

	test("holds nothing on a first pull, however many changes it brings", () => {
		const incoming = changes("seeder", 2_000)
		expect(shouldHold({ heldRecordCount: 0, incoming, firstPull: true })).toEqual([])
	})

	test("does not count a change with a cause: a log entry or a restore", () => {
		const pull = { heldRecordCount: 100, firstPull: false }
		const reSigned = [...changes("admin", 400, 12), ...changes("admin", 400, "restore")]
		expect(shouldHold({ ...pull, incoming: reSigned })).toEqual([])
		const mixed = [...changes("admin", 400, 12), ...changes("admin", 21)]
		expect(shouldHold({ ...pull, incoming: mixed })).toEqual(["admin"])
	})

	test("returns only the offending authors, sorted", () => {
		const pull = { heldRecordCount: 1_000, firstPull: false }
		const incoming = [...changes("zoe", 501), ...changes("ana", 501), ...changes("ben", 3)]
		expect(shouldHold({ ...pull, incoming })).toEqual(["ana", "zoe"])
	})

	test("with no records counted, one change is more than 20% of zero, so it is held", () => {
		expect(shouldHold({ heldRecordCount: 0, incoming: changes("x", 1), firstPull: false })).toEqual(
			["x"],
		)
	})

	test("creates never count, so adding records can't trip the hold", () => {
		const pull = { heldRecordCount: 100, firstPull: false }
		expect(shouldHold({ ...pull, incoming: kinds("importer", "create", 1_000) })).toEqual([])
		const mixed = [...kinds("phone", "create", 1_000), ...kinds("phone", "change", 20)]
		expect(shouldHold({ ...pull, incoming: mixed })).toEqual([])
	})

	test("a change and a delete count the same toward the 20%", () => {
		const pull = { heldRecordCount: 100, firstPull: false }
		expect(shouldHold({ ...pull, incoming: kinds("phone", "change", 21) })).toEqual(["phone"])
		expect(shouldHold({ ...pull, incoming: kinds("phone", "delete", 21) })).toEqual(["phone"])
	})

	test("only a numeric cause or a restore is exempt: null and text count", () => {
		const pull = { heldRecordCount: 100, firstPull: false }
		const nullCause = kinds("admin", "change", 21).map((change) => ({
			...change,
			cause: null as unknown as number,
		}))
		expect(shouldHold({ ...pull, incoming: nullCause })).toEqual(["admin"])
		const textCause = kinds("admin", "change", 21).map((change) => ({
			...change,
			cause: "12" as unknown as number,
		}))
		expect(shouldHold({ ...pull, incoming: textCause })).toEqual(["admin"])
	})

	test("refuses a change kind that is not create, change or delete", () => {
		const incoming = [{ author: "x", kind: "update" as unknown as "delete" }]
		expect(codeOf(() => shouldHold({ heldRecordCount: 100, incoming, firstPull: false }))).toBe(
			"invalid-input",
		)
	})

	test("refuses a record count that is not a whole, non-negative number", () => {
		expect(codeOf(() => shouldHold({ heldRecordCount: -1, incoming: [], firstPull: false }))).toBe(
			"invalid-input",
		)
		expect(codeOf(() => shouldHold({ heldRecordCount: 1.5, incoming: [], firstPull: false }))).toBe(
			"invalid-input",
		)
	})
})
