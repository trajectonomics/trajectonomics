import { formatClock, type JsonObject } from "../../src/index"
import { casesOf } from "./ops"

const PHONE = "0123456789abcdef"
const LAPTOP = "fedcba9876543210"
const at = (ms: number, counter: number, device: string): string =>
	formatClock({ ms, counter, device })

const state = (fields: JsonObject): JsonObject => ({
	type: "ledger.transaction",
	id: "t-1",
	fields,
})
const base = state({
	amount: ["120.00", at(1, 0, PHONE)],
	memo: ["coffee", at(1, 0, PHONE)],
})

/** The `setField` cases: a local edit must beat the field's clock, and a refused edit leaves nothing behind. */
export async function setFieldCases() {
	return casesOf([
		[
			"a clock that beats the field's clock sets the field",
			"set-field",
			{ state: base, name: "amount", value: "150.00", clock: at(2, 0, LAPTOP) },
			"The new clock is at millisecond 2, after the field's millisecond 1, so the edit is applied.",
		],
		[
			"a clock equal to the field's clock is refused",
			"set-field",
			{ state: base, name: "amount", value: "150.00", clock: at(1, 0, PHONE) },
			"Equal is not beating: a local edit always ticks first, so an equal clock is a bug and is refused with invalid-input (ADR 0006, decision 5).",
		],
		[
			"a clock behind the field's clock is refused",
			"set-field",
			{ state: base, name: "amount", value: "150.00", clock: at(0, 9, LAPTOP) },
			"Millisecond 0 is behind millisecond 1, even with a counter of 9, so the edit is refused.",
		],
		[
			"a field the record does not have yet takes any clock",
			"set-field",
			{ state: base, name: "payee", value: "Cafe", clock: at(1, 0, PHONE) },
			"With no current clock, nothing beats nothing, so the first write of a field is accepted.",
		],
		[
			"null clears an optional field",
			"set-field",
			{ state: base, name: "memo", value: null, clock: at(3, 0, PHONE) },
			"null is a valid value for an optional field (ADR 0006, decision 3), so memo is cleared at a later clock.",
		],
		[
			"a clock that is not in the clock format is refused",
			"set-field",
			{ state: base, name: "memo", value: "x", clock: "not-a-clock" },
			"not-a-clock is not 32 lowercase hex characters, so it is invalid-clock, which is checked before the field's clock.",
		],
		[
			"a clock that is a number is refused",
			"set-field",
			{ state: base, name: "memo", value: "x", clock: 5 },
			"A clock must be text in the clock format, so a number is refused as invalid-clock.",
		],
		[
			"a record with a field that is not a pair is refused before the edit",
			"set-field",
			{ state: state({ memo: "lunch" }), name: "amount", value: "1.00", clock: at(2, 0, PHONE) },
			"The record's own fields are checked first, so a bare memo makes the whole edit invalid-input.",
		],
		[
			"a record whose id is a number is refused before its clock",
			"set-field",
			{ state: { ...base, id: 5 }, name: "memo", value: "x", clock: "not-a-clock" },
			"The state decodes first: an id that is not text is invalid-input, checked before the clock's format, so the answer is not invalid-clock.",
		],
		[
			"a record whose type holds a lone surrogate is refused",
			"set-field",
			{
				state: { ...base, type: "ledger.\ud800transaction" },
				name: "memo",
				value: "x",
				clock: at(2, 0, PHONE),
			},
			"A type with a lone surrogate is not text a decoder can read, so the state decode refuses it invalid-input before the edit.",
		],
	])
}
