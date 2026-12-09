import { describe, expect, test } from "bun:test"
import { SyncError } from "./errors"
import { readJson } from "./json-read"

/** The code a text is refused with, or `undefined` when it reads. */
function refusedWith(text: string): string | undefined {
	try {
		readJson(text)
		return undefined
	} catch (error) {
		return error instanceof SyncError ? error.code : "not a SyncError"
	}
}

describe("readJson (ADR 0010, decision 1)", () => {
	test("reads a text the way JSON.parse does, with -0 as 0", () => {
		expect(readJson('{"a":[-0,1e2,1.5]}')).toEqual({ a: [0, 100, 1.5] })
		expect(Object.is(readJson("-0"), 0)).toBe(true)
	})

	test("keeps the last value of a repeated name at the place of its first occurrence", () => {
		const value = readJson('{"b":1,"a":2,"b":3}') as Record<string, unknown>
		expect(Object.keys(value)).toEqual(["b", "a"])
		expect(value).toEqual({ b: 3, a: 2 })
	})

	test("rewrites a -0 under the name __proto__ as an own member, so it reads as 0", () => {
		const value = readJson('{"__proto__":-0}') as Record<string, unknown>
		expect(Object.getOwnPropertyDescriptor(value, "__proto__")?.value).toBe(0)
	})

	test("accepts 64 levels of arrays and objects and refuses level 65, empty or not", () => {
		const arrays = (depth: number) => "[".repeat(depth) + "]".repeat(depth)
		expect(refusedWith(arrays(64))).toBeUndefined()
		expect(refusedWith(arrays(65))).toBe("invalid-input")
		expect(refusedWith(`${'{"a":'.repeat(64)}{}${"}".repeat(64)}`)).toBe("invalid-input")
		expect(refusedWith(`${'{"a":'.repeat(63)}{}${"}".repeat(63)}`)).toBeUndefined()
	})

	test("refuses a 100,000-deep text as invalid-input, without a stack overflow", () => {
		const deep = "[".repeat(100_000) + "]".repeat(100_000)
		expect(refusedWith(deep)).toBe("invalid-input")
	})

	test("refuses a number too large for a double, and reads a whole one past 2^53 as the nearest double", () => {
		expect(refusedWith("1e400")).toBe("invalid-input")
		expect(refusedWith("-1e400")).toBe("invalid-input")
		expect(readJson("9007199254740993")).toBe(9007199254740992)
	})

	test("refuses a string or a member name with a lone surrogate, and reads a surrogate pair", () => {
		expect(refusedWith('"\\ud800"')).toBe("invalid-input")
		expect(refusedWith('{"\\udc00":1}')).toBe("invalid-input")
		expect(readJson('"\\ud83d\\ude00"')).toBe("\u{1f600}")
	})

	test("reads $serde_json::private::RawValue as an ordinary name", () => {
		expect(readJson('{"$serde_json::private::RawValue":"x"}')).toEqual({
			"$serde_json::private::RawValue": "x",
		})
	})

	test("refuses text that is not JSON, and a value that is not text", () => {
		expect(refusedWith("{")).toBe("invalid-input")
		expect(refusedWith("1 2")).toBe("invalid-input")
		expect(refusedWith("﻿1")).toBe("invalid-input")
		expect(refusedWith("")).toBe("invalid-input")
		expect(refusedWith(1 as unknown as string)).toBe("invalid-input")
	})
})
