import { at, base, LAPTOP, PHONE, record, withField } from "./merge-fixtures"
import { casesOf } from "./ops"

/** The field checks: a field must be a [value, clock] pair with a clock in the format, and a __proto__ field is an ordinary one. */
export async function mergeFieldCases() {
	return casesOf([
		[
			"a field that is a bare value, not a [value, clock] pair, is refused",
			"merge-records",
			{ a: record({ ...base(), memo: "lunch" }), b: record(base()) },
			"A field has to be a two-item array. A bare string is refused with invalid-input before anything merges.",
		],
		[
			"a field whose clock is not in the clock format is refused",
			"merge-records",
			{ a: record({ ...base(), amount: ["evil", "zzzz"] }), b: record(base()) },
			"The clock 'zzzz' is not 32 lowercase hex characters, so the field is not a valid pair, and the merge throws invalid-input.",
		],
		[
			"a clock that is a number, not text, is refused",
			"merge-records",
			{ a: record({ ...base(), amount: ["150.00", 5] }), b: record(base()) },
			"A clock must be text in the clock format. A number is refused, so no coercion can make it match.",
		],
		[
			"a field named __proto__, parsed from JSON, survives the merge as an ordinary field",
			"merge-records",
			{
				a: JSON.parse(
					`{"type":"ledger.transaction","id":"t-1","fields":{"__proto__":["hello","${at(3, 0, PHONE)}"],"amount":["120.00","${at(1, 0, PHONE)}"]}}`,
				),
				b: record(withField("memo", "lunch", at(2, 0, LAPTOP))),
			},
			"A __proto__ field from JSON.parse is an own property. The merge keeps it with its value, so the output's own __proto__ is ['hello', clock] and its prototype is unchanged.",
		],
	])
}
