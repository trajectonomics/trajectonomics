import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	canonicalize,
	formatClock,
	type RecordState,
	sha256,
	stateHash,
	toHex,
	utf8,
} from "./index"

const PHONE = "0123456789abcdef"
const at = (ms: number) => formatClock({ ms, counter: 0, device: PHONE })
const record = (type: string, id: string, memo: string, ms = 1): RecordState => ({
	type,
	id,
	fields: { memo: [memo, at(ms)] },
})
const hex = (records: readonly RecordState[]) => toHex(stateHash(records))

describe("stateHash", () => {
	test("the empty state hashes to the SHA-256 of the empty JSON array", () => {
		expect(hex([])).toBe(toHex(sha256(utf8("[]"))))
	})

	test("the order records are given in does not change the hash", () => {
		const a = record("ledger.transaction", "t-1", "lunch")
		const b = record("note", "n-1", "remember")
		expect(hex([a, b])).toBe(hex([b, a]))
	})

	test("records sort by type, then id, so two ids of one type keep their order", () => {
		const a = record("note", "n-1", "x")
		const b = record("note", "n-2", "y")
		const sorted = [a, b].map(({ type, id, fields }) => ({ type, id, fields }))
		expect(hex([b, a])).toBe(toHex(sha256(utf8(canonicalize(sorted as never)))))
	})

	test("a sync.* record does not change the hash, whatever it holds", () => {
		const a = record("note", "n-1", "x")
		const device: RecordState = {
			type: "sync.device",
			id: "0123456789abcdef",
			fields: { point: [7, at(2)] },
		}
		expect(hex([a, device])).toBe(hex([a]))
		expect(hex([device])).toBe(hex([]))
	})

	test("the hash covers the fields with their clocks", () => {
		const a = record("note", "n-1", "x", 1)
		const later = record("note", "n-1", "x", 2)
		expect(hex([a])).not.toBe(hex([later]))
	})

	test("two records with one type and id throw invalid-input", () => {
		const a = record("note", "n-1", "x")
		expect(codeOf(() => stateHash([a, { ...a, fields: { memo: ["y", at(9)] } }]))).toBe(
			"invalid-input",
		)
	})

	test("a field that is not a [value, clock] pair throws invalid-input", () => {
		const bad = {
			type: "note",
			id: "n-1",
			fields: { memo: "not a pair" },
		} as unknown as RecordState
		expect(codeOf(() => stateHash([bad]))).toBe("invalid-input")
	})

	test("a field with an invalid clock throws invalid-input", () => {
		const bad = {
			type: "note",
			id: "n-1",
			fields: { memo: ["x", "nope"] },
		} as unknown as RecordState
		expect(codeOf(() => stateHash([bad]))).toBe("invalid-input")
	})

	test("hostile input throws invalid-input, never another error (found by the fuzzer)", () => {
		const shapes: unknown[] = [
			"not a list",
			[null],
			[["a", "list"]],
			[{ id: "n-1", fields: {} }],
			[{ type: ["note"], id: "n-1", fields: {} }],
			[{ type: "note", id: 7, fields: {} }],
		]
		for (const shape of shapes) {
			expect(codeOf(() => stateHash(shape as RecordState[]))).toBe("invalid-input")
		}
	})
})
