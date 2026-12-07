import { formatClock, type JsonObject, type JsonValue } from "../../src/index"
import { clockCases } from "./cases-clock"
import type { VectorFile } from "./helpers"
import { casesOf } from "./ops"

const PHONE = "0123456789abcdef"
const LAPTOP = "fedcba9876543210"
const at = (ms: number, counter: number, device: string): string =>
	formatClock({ ms, counter, device })

/** A transaction record as the merge reads it: every field with its clock. */
const record = (fields: JsonObject): JsonObject => ({
	type: "ledger.transaction",
	id: "t-1",
	fields,
})
const legs = [
	{ account: "kbank", amount: "-120.00", currency: "THB" },
	{ account: "food", amount: "120.00", currency: "THB" },
]
const base = (): JsonObject => ({
	amount: ["120.00", at(1, 0, PHONE)],
	memo: ["coffee", at(1, 0, PHONE)],
	deleted: [false, at(1, 0, PHONE)],
	legs: [legs, at(1, 0, PHONE)],
})
const withField = (name: string, value: JsonValue, clock: string): JsonObject => ({
	...base(),
	[name]: [value, clock],
})

/** The merge and clock vectors: concurrent edits, deletes, restores, unknown fields, and the clock rules. */
export async function mergeFile(): Promise<VectorFile> {
	const cases = await casesOf([
		[
			"a phone's amount and a laptop's memo both survive",
			"merge-records",
			{
				a: record(withField("amount", "150.00", at(10, 0, PHONE))),
				b: record(withField("memo", "lunch", at(11, 0, LAPTOP))),
			},
		],
		[
			"the later clock wins when both devices edit one field",
			"merge-records",
			{
				a: record(withField("amount", "100.00", at(10, 0, PHONE))),
				b: record(withField("amount", "200.00", at(20, 0, LAPTOP))),
			},
		],
		[
			"a delete survives a later edit to another field, so the record stays deleted",
			"merge-records",
			{
				a: record(withField("deleted", true, at(5, 0, PHONE))),
				b: record(withField("memo", "lunch", at(9, 0, LAPTOP))),
			},
		],
		[
			"a restore sets deleted to false at a later clock",
			"merge-records",
			{
				a: record(withField("deleted", true, at(5, 0, PHONE))),
				b: record(withField("deleted", false, at(6, 0, LAPTOP))),
			},
		],
		[
			"unknown and app-extension fields survive from both sides",
			"merge-records",
			{
				a: record({ ...base(), "openjot.source": ["slip", at(3, 0, LAPTOP)] }),
				b: record({ ...base(), "future.field": [[1, 2], at(4, 0, PHONE)] }),
			},
		],
		[
			"equal clocks with equal values merge to that value",
			"merge-records",
			{
				a: record(withField("amount", "1.00", at(7, 0, PHONE))),
				b: record(withField("amount", "1.00", at(7, 0, PHONE))),
			},
		],
		[
			"equal clocks with different values are refused",
			"merge-records",
			{
				a: record(withField("amount", "1.00", at(7, 0, PHONE))),
				b: record(withField("amount", "2.00", at(7, 0, PHONE))),
			},
		],
		[
			"two different records are not merged",
			"merge-records",
			{ a: record(base()), b: { ...record(base()), id: "t-2" } },
		],
	])
	return {
		note: "The hybrid logical clock (12 hex digits of milliseconds, 4 of a counter, 16 of a device id) and the field-by-field merge (ADR 0006, decision 5). A merge keeps each field's newer clock; equal clocks must carry equal values. A clock more than 24 hours ahead of the device is refused, and a refused clock moves nothing.",
		cases: [...cases, ...(await clockCases())],
	}
}
