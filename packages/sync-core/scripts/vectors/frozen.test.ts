import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import type { JsonObject } from "../../src/index"
import { checkFrozen, type Frozen, freezeEntries } from "./frozen"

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

describe("checkFrozen", () => {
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

describe("freezeEntries", () => {
	test("currencies.json is keyed by each minorDigits code, and log-fixtures.json by each log", () => {
		const digests = freezeEntries({
			"currencies.json": { minorDigits: { AED: 2 } },
			"log-fixtures.json": { logs: { valid: { entries: [] } } },
		})
		expect(Object.keys(digests["currencies.json"] ?? {})).toEqual(["AED"])
		expect(Object.keys(digests["log-fixtures.json"] ?? {})).toEqual(["valid"])
	})
})

describe("the committed vectors", () => {
	test("every frozen case in released-vectors.json still matches vectors/", () => {
		const current = Object.fromEntries(
			readdirSync(vectors).map((name) => [
				name,
				JSON.parse(readFileSync(`${vectors}${name}`, "utf8")) as JsonObject,
			]),
		)
		expect(checkFrozen(released, current)).toEqual([])
	})
})
