import { formatClock, type JsonObject, type JsonValue } from "../../src/index"

export const PHONE = "0123456789abcdef"
export const LAPTOP = "fedcba9876543210"
export const at = (ms: number, counter: number, device: string): string =>
	formatClock({ ms, counter, device })

/** A transaction record as the merge reads it: every field with its clock. */
export const record = (fields: JsonObject): JsonObject => ({
	type: "ledger.transaction",
	id: "t-1",
	fields,
})
export const legs = [
	{ account: "kbank", amount: "-120.00", currency: "THB" },
	{ account: "food", amount: "120.00", currency: "THB" },
]
export const base = (): JsonObject => ({
	amount: ["120.00", at(1, 0, PHONE)],
	memo: ["coffee", at(1, 0, PHONE)],
	deleted: [false, at(1, 0, PHONE)],
	legs: [legs, at(1, 0, PHONE)],
})
export const withField = (name: string, value: JsonValue, clock: string): JsonObject => ({
	...base(),
	[name]: [value, clock],
})
