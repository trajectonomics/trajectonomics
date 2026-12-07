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

describe("field-by-field merge", () => {
	test("keeps a phone's amount edit and a laptop's memo edit together", () => {
		const phone = setField(base, "amount", "150.00", at(10, 0, PHONE))
		const laptop = setField(base, "memo", "lunch", at(11, 0, LAPTOP))
		const merged = mergeRecords(phone, laptop)
		expect(valuesOf(merged)).toEqual({ amount: "150.00", memo: "lunch", deleted: false })
	})

	test("keeps the value with the later clock when both sides edit one field", () => {
		const early = setField(base, "amount", "100.00", at(10, 0, PHONE))
		const late = setField(base, "amount", "200.00", at(20, 0, LAPTOP))
		expect(mergeRecords(early, late).fields["amount"]).toEqual(["200.00", at(20, 0, LAPTOP)])
	})

	test("keeps a delete when another field was edited later, so the record stays deleted", () => {
		const deleted = setField(base, "deleted", true, at(5, 0, PHONE))
		const edited = setField(base, "memo", "lunch", at(9, 0, LAPTOP))
		expect(valuesOf(mergeRecords(deleted, edited))).toMatchObject({ deleted: true, memo: "lunch" })
	})

	test("restores a record when a later edit sets deleted to false", () => {
		const deleted = setField(base, "deleted", true, at(5, 0, PHONE))
		const restored = setField(deleted, "deleted", false, at(6, 0, LAPTOP))
		expect(valuesOf(mergeRecords(deleted, restored))["deleted"]).toBe(false)
	})

	test("keeps unknown and app-extension fields from both sides", () => {
		const newer = setField(base, "openjot.source", "slip", at(3, 0, LAPTOP))
		const legacy = setField(base, "future.field", [1, 2], at(4, 0, PHONE))
		const merged = mergeRecords(newer, legacy)
		expect(valuesOf(merged)).toMatchObject({
			"openjot.source": "slip",
			"future.field": [1, 2],
		})
	})

	test("accepts equal clocks that carry equal values", () => {
		const clock = at(7, 0, PHONE)
		const a = setField(base, "amount", "1.00", clock)
		const b = setField(base, "amount", "1.00", clock)
		expect(mergeRecords(a, b)).toEqual(a)
	})

	test("refuses equal clocks with different values, which no edit can produce", () => {
		const clock = at(7, 0, PHONE)
		const a = setField(base, "amount", "1.00", clock)
		const b = setField(base, "amount", "2.00", clock)
		expect(codeOf(() => mergeRecords(a, b))).toBe("clock-conflict")
	})

	test("refuses to merge two different records", () => {
		const other = { ...base, id: "t2" }
		expect(codeOf(() => mergeRecords(base, other))).toBe("invalid-input")
		expect(codeOf(() => mergeRecords(base, { ...base, type: "ledger.account" }))).toBe(
			"invalid-input",
		)
	})

	test("returns a frozen record and leaves both inputs unchanged", () => {
		const before = JSON.stringify(base)
		const merged = mergeRecords(base, setField(base, "memo", "x", at(2, 0, LAPTOP)))
		expect(Object.isFrozen(merged)).toBe(true)
		expect(Object.isFrozen(merged.fields)).toBe(true)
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
})
