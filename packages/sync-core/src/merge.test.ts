import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { formatClock, mergeRecords, type RecordState, setField, valuesOf } from "./index"

const PHONE = "0123456789abcdef"
const LAPTOP = "fedcba9876543210"
const at = (ms: number, counter: number, device: string) => formatClock({ ms, counter, device })
const txn = (fields: RecordState["fields"]): RecordState => ({
	type: "ledger.transaction",
	id: "t1",
	fields,
})

const base = txn({
	amount: ["120.00", at(1, 0, PHONE)],
	memo: ["coffee", at(1, 0, PHONE)],
	deleted: [false, at(1, 0, PHONE)],
})
const merged = (a: RecordState, b: RecordState): RecordState => mergeRecords(a, b).state

describe("field-by-field merge", () => {
	test("keeps a phone's amount edit and a laptop's memo edit together", () => {
		const phone = setField(base, "amount", "150.00", at(10, 0, PHONE))
		const laptop = setField(base, "memo", "lunch", at(11, 0, LAPTOP))
		expect(valuesOf(merged(phone, laptop))).toEqual({
			amount: "150.00",
			memo: "lunch",
			deleted: false,
		})
	})

	test("keeps the value with the later clock when both sides edit one field", () => {
		const early = setField(base, "amount", "100.00", at(10, 0, PHONE))
		const late = setField(base, "amount", "200.00", at(20, 0, LAPTOP))
		expect(merged(early, late).fields["amount"]).toEqual(["200.00", at(20, 0, LAPTOP)])
		expect(mergeRecords(early, late).conflicts).toEqual([])
	})

	test("keeps a delete when another field was edited later, so the record stays deleted", () => {
		const deleted = setField(base, "deleted", true, at(5, 0, PHONE))
		const edited = setField(base, "memo", "lunch", at(9, 0, LAPTOP))
		expect(valuesOf(merged(deleted, edited))).toMatchObject({ deleted: true, memo: "lunch" })
	})

	test("restores a record when a later edit sets deleted to false", () => {
		const deleted = setField(base, "deleted", true, at(5, 0, PHONE))
		const restored = setField(deleted, "deleted", false, at(6, 0, LAPTOP))
		expect(valuesOf(merged(deleted, restored))["deleted"]).toBe(false)
	})

	test("keeps unknown and app-extension fields from both sides", () => {
		const newer = setField(base, "openjot.source", "slip", at(3, 0, LAPTOP))
		const legacy = setField(base, "future.field", [1, 2], at(4, 0, PHONE))
		expect(valuesOf(merged(newer, legacy))).toMatchObject({
			"openjot.source": "slip",
			"future.field": [1, 2],
		})
	})

	test("keeps a field named __proto__ as an ordinary field, whichever side it is on", () => {
		const parsed = JSON.parse(
			`{"type":"ledger.transaction","id":"t1","fields":{"__proto__":["hi","${at(3, 0, PHONE)}"]}}`,
		) as RecordState
		const result = merged(parsed, base)
		expect(Object.hasOwn(result.fields, "__proto__")).toBe(true)
		expect(Object.getPrototypeOf(result.fields)).toBe(Object.prototype)
		expect(Object.getOwnPropertyDescriptor(result.fields, "__proto__")?.value).toEqual([
			"hi",
			at(3, 0, PHONE),
		])
		expect(Object.getPrototypeOf(valuesOf(result))).toBe(Object.prototype)
		expect(valuesOf(result)).toHaveProperty("__proto__", "hi")
	})

	test("accepts equal clocks that carry equal values, with no conflict", () => {
		const clock = at(7, 0, PHONE)
		const a = setField(base, "amount", "1.00", clock)
		const b = setField(base, "amount", "1.00", clock)
		expect(mergeRecords(a, b)).toEqual({ state: a, conflicts: [] })
	})

	test("an equal clock with different values keeps the greater canonical value and reports the field", () => {
		const clock = at(7, 0, PHONE)
		const a = setField(base, "amount", "1.00", clock)
		const b = setField(base, "amount", "2.00", clock)
		expect(mergeRecords(a, b)).toEqual({ state: b, conflicts: ["amount"] })
		expect(mergeRecords(b, a)).toEqual({ state: b, conflicts: ["amount"] })
	})

	test("an equal clock with values that differ only in key order is not a conflict", () => {
		const clock = at(7, 0, PHONE)
		const a = setField(base, "amount", { x: 1, y: 2 }, clock)
		const b = setField(base, "amount", { y: 2, x: 1 }, clock)
		expect(mergeRecords(a, b).conflicts).toEqual([])
	})

	test("refuses to merge two different records", () => {
		const other = { ...base, id: "t2" }
		expect(codeOf(() => mergeRecords(base, other))).toBe("invalid-input")
		expect(codeOf(() => mergeRecords(base, { ...base, type: "ledger.account" }))).toBe(
			"invalid-input",
		)
	})

	test("refuses a field that is not a [value, clock] pair, on either side, before merging", () => {
		const bare = txn({ ...base.fields, memo: "lunch" as unknown as [string, string] })
		expect(codeOf(() => mergeRecords(bare, base))).toBe("invalid-input")
		expect(codeOf(() => mergeRecords(base, bare))).toBe("invalid-input")
		const forged = txn({ ...base.fields, evil: ["evil", "zzzz"] as unknown as [string, string] })
		expect(codeOf(() => mergeRecords(base, forged))).toBe("invalid-input")
	})

	test("refuses a clock that is not text in the clock format", () => {
		const numeric = txn({ amount: ["150.00", 5] as unknown as [string, string] })
		expect(codeOf(() => mergeRecords(numeric, base))).toBe("invalid-input")
		const fields = { amount: ["150.00", "not-a-clock"] } as unknown as RecordState["fields"]
		expect(codeOf(() => mergeRecords(txn(fields), base))).toBe("invalid-input")
	})

	test("refuses fields that are not an object", () => {
		const broken = { ...base, fields: null } as unknown as RecordState
		expect(codeOf(() => mergeRecords(broken, base))).toBe("invalid-input")
		const listed = { ...base, fields: [] } as unknown as RecordState
		expect(codeOf(() => mergeRecords(listed, base))).toBe("invalid-input")
	})

	test("returns a frozen record and leaves both inputs unchanged", () => {
		const before = JSON.stringify(base)
		const result = mergeRecords(base, setField(base, "memo", "x", at(2, 0, LAPTOP))).state
		expect(Object.isFrozen(result)).toBe(true)
		expect(Object.isFrozen(result.fields)).toBe(true)
		expect(JSON.stringify(base)).toBe(before)
	})
})

describe("setField", () => {
	test("sets one field without changing the record it was given", () => {
		const edited = setField(base, "payee", "Cafe", at(8, 0, PHONE))
		expect(valuesOf(edited)).toMatchObject({ payee: "Cafe", memo: "coffee" })
		expect(valuesOf(base)).not.toHaveProperty("payee")
	})

	test("refuses a clock that is not in the clock format", () => {
		expect(codeOf(() => setField(base, "memo", "x", "not-a-clock"))).toBe("invalid-clock")
	})

	test("refuses a clock that does not beat the field's current clock", () => {
		expect(codeOf(() => setField(base, "memo", "x", at(1, 0, PHONE)))).toBe("invalid-input")
		expect(codeOf(() => setField(base, "memo", "x", at(0, 9, LAPTOP)))).toBe("invalid-input")
		expect(codeOf(() => setField(base, "memo", "x", at(1, 1, LAPTOP)))).toBe("none")
	})

	test("clears an optional field to null", () => {
		expect(valuesOf(setField(base, "memo", null, at(2, 0, PHONE)))).toMatchObject({ memo: null })
	})

	test("refuses a record with a field that is not a pair", () => {
		const bare = txn({ memo: "lunch" } as unknown as RecordState["fields"])
		expect(codeOf(() => setField(bare, "amount", "1.00", at(2, 0, PHONE)))).toBe("invalid-input")
	})
})
