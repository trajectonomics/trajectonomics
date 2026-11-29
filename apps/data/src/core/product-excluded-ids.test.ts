import { describe, expect, test } from "bun:test"
import { parseExcludedIdsStrict } from "./product-query"

/** Synthetic ids, hand-written; none identifies an install. */
const ID_A = "11111111-1111-4111-8111-111111111111"
const ID_B = "22222222-2222-4222-8222-222222222222"
const HOSTILE = "x') OR 1=1 --"

describe("parseExcludedIdsStrict", () => {
	test("returns null when the secret is absent, empty or only spaces", () => {
		expect(parseExcludedIdsStrict(undefined)).toBeNull()
		expect(parseExcludedIdsStrict("")).toBeNull()
		expect(parseExcludedIdsStrict("   ")).toBeNull()
	})

	test("lowercases and trims a valid comma-separated list", () => {
		expect(parseExcludedIdsStrict(` ${ID_A.toUpperCase()} , ${ID_B} `)).toEqual([ID_A, ID_B])
	})

	test("returns null for newlines, semicolons, quotes and one bad item", () => {
		expect(parseExcludedIdsStrict(`${ID_A}\n${ID_B}`)).toBeNull()
		expect(parseExcludedIdsStrict(`${ID_A};${ID_B}`)).toBeNull()
		expect(parseExcludedIdsStrict(`'${ID_A}'`)).toBeNull()
		expect(parseExcludedIdsStrict(`${ID_A},${HOSTILE}`)).toBeNull()
		expect(parseExcludedIdsStrict(`${ID_A},not-an-id`)).toBeNull()
	})
})
