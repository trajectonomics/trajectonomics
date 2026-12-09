import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { canonicalize, type JsonValue, SyncError } from "./index"

function thrownMessage(call: () => unknown): string {
	try {
		call()
		return ""
	} catch (error) {
		return (error as Error).message
	}
}

describe("canonicalize (RFC 8785 subset)", () => {
	test("writes null, booleans, strings and integers", () => {
		expect(canonicalize(null)).toBe("null")
		expect(canonicalize(true)).toBe("true")
		expect(canonicalize(false)).toBe("false")
		expect(canonicalize('a"b\n')).toBe('"a\\"b\\n"')
		expect(canonicalize(0)).toBe("0")
		expect(canonicalize(-0)).toBe("0")
		expect(canonicalize(-42)).toBe("-42")
		expect(canonicalize(Number.MAX_SAFE_INTEGER)).toBe("9007199254740991")
	})

	test("sorts object keys by UTF-16 code units, not by code point", () => {
		// In code points U+FF5E comes before U+1F600. In UTF-16 the astral key starts with the
		// surrogate 0xD83D, which is below 0xFF5E, so the astral key sorts first.
		const value = { "\uff5e": 1, "\u{1f600}": 2, b: 3, a: 4 }
		expect(canonicalize(value)).toBe(`{"a":4,"b":3,"\u{1f600}":2,"\uff5e":1}`)
	})

	test("writes nested arrays and objects with no whitespace", () => {
		expect(canonicalize({ z: [1, { y: null, x: [true] }], a: "" })).toBe(
			'{"a":"","z":[1,{"x":[true],"y":null}]}',
		)
		expect(canonicalize([])).toBe("[]")
		expect(canonicalize({})).toBe("{}")
	})

	test("accepts a null-prototype object", () => {
		const value: Record<string, number> = Object.create(null)
		value["k"] = 1
		expect(canonicalize(value)).toBe('{"k":1}')
	})

	test("rejects a non-integer number", () => {
		expect(() => canonicalize(1.5)).toThrow(SyncError)
		expect(() => canonicalize(Number.NaN)).toThrow(/integers only/)
		expect(() => canonicalize(Number.POSITIVE_INFINITY)).toThrow(SyncError)
	})

	test("rejects an unsafe integer", () => {
		expect(() => canonicalize(2 ** 53)).toThrow(/safe integers only/)
	})

	test("rejects an undefined member and a non-plain object", () => {
		expect(() => canonicalize({ a: undefined } as unknown as Record<string, number>)).toThrow(
			/undefined/,
		)
		expect(() => canonicalize(new Uint8Array(1) as unknown as Record<string, number>)).toThrow(
			SyncError,
		)
		expect(() => canonicalize(new Date(0) as unknown as Record<string, number>)).toThrow(SyncError)
	})

	test("rejects a lone surrogate in a string or an object key, and a sparse array", () => {
		expect(() => canonicalize("\ud800")).toThrow(/lone surrogate/)
		expect(() => canonicalize({ "\udc00": 1 })).toThrow(/lone surrogate/)
		expect(canonicalize("\u{1f600}")).toBe(JSON.stringify("\u{1f600}"))
		const sparse: JsonValue[] = []
		sparse[1] = 1
		expect(() => canonicalize(sparse)).toThrow(/sparse array/)
	})

	test("error messages never repeat the rejected value, because a value can be an amount", () => {
		for (const value of [1.2345678, 9007199254740992, "\ud800x"]) {
			const message = thrownMessage(() => canonicalize(value as JsonValue))
			expect(message).not.toBe("")
			expect(message).not.toContain(String(value))
		}
	})

	test("rejects a value outside the JSON subset", () => {
		expect(() => canonicalize(1n as unknown as number)).toThrow(/unsupported JSON value/)
	})

	test("canonicalizes 64 levels and refuses level 65, even an empty container (ADR 0011, decision 2)", () => {
		const arrays = (depth: number): JsonValue => {
			let value: JsonValue = []
			for (let level = 1; level < depth; level++) value = [value]
			return value
		}
		expect(canonicalize(arrays(64))).toBe(`${"[".repeat(64)}${"]".repeat(64)}`)
		expect(codeOf(() => canonicalize(arrays(65)))).toBe("invalid-json-value")
		expect(codeOf(() => canonicalize({ a: arrays(64) }))).toBe("invalid-json-value")
	})

	test("refuses a value 100,000 levels deep before it descends, so the stack never overflows", () => {
		let value: JsonValue = []
		for (let level = 1; level < 100_000; level++) value = [value]
		expect(codeOf(() => canonicalize(value))).toBe("invalid-json-value")
	})
})
