import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import type { JsonObject } from "../../src/index"
import { checkFrozen, digest, type Frozen, freezeEntries, readVectorFiles } from "./frozen"

const vectors = fileURLToPath(new URL("../../vectors/", import.meta.url))
const released = JSON.parse(
	readFileSync(fileURLToPath(new URL("../../released-vectors.json", import.meta.url)), "utf8"),
) as Frozen

const files: Record<string, JsonObject> = {
	"a.json": {
		cases: [
			{ name: "one", op: "x", outputs: { value: 1 } },
			{ name: "two", op: "x", outputs: { value: 2 } },
		],
	},
}
const frozen = freezeEntries(files)

describe("a released case may be added to, never changed or removed", () => {
	test("an unchanged frozen file passes", () => {
		expect(checkFrozen(frozen, files)).toEqual([])
	})

	test("a frozen case whose expected output changed is named", () => {
		const changed = {
			"a.json": {
				cases: [
					{ name: "one", op: "x", outputs: { value: 9 } },
					{ name: "two", op: "x", outputs: { value: 2 } },
				],
			},
		}
		expect(checkFrozen(frozen, changed)).toEqual(['a.json: case "one" changed'])
	})

	test("a frozen case that is gone is named", () => {
		const removed = { "a.json": { cases: [{ name: "one", op: "x", outputs: { value: 1 } }] } }
		expect(checkFrozen(frozen, removed)).toEqual(['a.json: case "two" is missing'])
	})

	test("a frozen file that is gone is named", () => {
		expect(checkFrozen(frozen, {})).toEqual(["a.json: the frozen file is missing"])
	})

	test("a name that appears twice in one file is named, even if the file is not frozen", () => {
		const twice = {
			"b.json": {
				cases: [
					{ name: "same", op: "x", outputs: { value: 1 } },
					{ name: "same", op: "x", outputs: { value: 2 } },
				],
			},
		}
		expect(checkFrozen({}, twice)).toEqual(['b.json: case "same" is named more than once'])
	})

	test("an added case or an added file is allowed", () => {
		const grown = {
			"a.json": {
				cases: [
					{ name: "one", op: "x", outputs: { value: 1 } },
					{ name: "two", op: "x", outputs: { value: 2 } },
					{ name: "three", op: "x", outputs: { value: 3 } },
				],
			},
			"c.json": { cases: [{ name: "fresh", op: "x", outputs: {} }] },
		}
		expect(checkFrozen(frozen, grown)).toEqual([])
	})

	test("the key order of a case does not change its frozen digest", () => {
		const reordered = {
			"a.json": {
				cases: [
					{ outputs: { value: 1 }, op: "x", name: "one" },
					{ name: "two", op: "x", outputs: { value: 2 } },
				],
			},
		}
		expect(checkFrozen(frozen, reordered)).toEqual([])
	})
})

describe("every kind of vector file is frozen, or refused", () => {
	test("currencies.json is keyed by each minorDigits code, and log-fixtures.json by each log", () => {
		const digests = freezeEntries({
			"currencies.json": { minorDigits: { AED: 2 } },
			"log-fixtures.json": { logs: { valid: { entries: [] } } },
		})
		expect(Object.keys(digests["currencies.json"] ?? {})).toEqual(["AED"])
		expect(Object.keys(digests["log-fixtures.json"] ?? {})).toEqual(["valid"])
	})

	test("a scenario in a subfolder is keyed by its id", () => {
		const digests = freezeEntries({
			"scenarios/rollback.json": { id: "rollback", threat: "T3", steps: [] },
		})
		expect(Object.keys(digests["scenarios/rollback.json"] ?? {})).toEqual(["rollback"])
	})

	test("a file of an unknown shape is refused, so it can never go unfrozen silently", () => {
		expect(() => freezeEntries({ "odd.json": { steps: [] } })).toThrow(
			"odd.json: no cases, minorDigits, logs or scenario id",
		)
	})
})

describe("values JCS refuses still change the digest when they change", () => {
	test("a number JCS refuses, at 1.5 and at 2^53", () => {
		expect(digest({ amount: 1.5 })).not.toBe(digest({ amount: 2.5 }))
		expect(digest({ amount: 2 ** 53 })).not.toBe(digest({ amount: 2 ** 53 + 2 }))
	})

	test("a lone surrogate", () => {
		expect(digest({ text: "\uD800" })).not.toBe(digest({ text: "\uD801" }))
	})

	test("a real key that starts with $ never collides with an escaped value", () => {
		expect(digest({ amount: 1.5 })).not.toBe(digest({ amount: { $number: "1.5" } }))
		expect(digest({ text: "\uD800" })).not.toBe(digest({ text: { $string: '"\\ud800"' } }))
	})
})

describe("the committed vectors", () => {
	test("every frozen case in released-vectors.json still matches vectors/", () => {
		expect(checkFrozen(released, readVectorFiles(vectors))).toEqual([])
	})
})
