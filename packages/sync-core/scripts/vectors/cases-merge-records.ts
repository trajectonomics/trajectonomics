import { at, base, LAPTOP, PHONE, record, withField } from "./merge-fixtures"
import { casesOf } from "./ops"

/** Record-level merges: concurrent edits, deletes, restores, unknown fields, and the two-value ties. */
export async function mergeRecordCases() {
	return casesOf([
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
			"equal clocks with different values: the greater canonical value wins and is reported",
			"merge-records",
			{
				a: record(withField("amount", "1.00", at(7, 0, PHONE))),
				b: record(withField("amount", "2.00", at(7, 0, PHONE))),
			},
			'The two values are the strings "1.00" and "2.00" at one clock. Canonical JSON of "2.00" is greater, so it wins, and amount is listed in conflicts so the record can be flagged (ADR 0006, decision 5).',
		],
		[
			"two different records are not merged",
			"merge-records",
			{ a: record(base()), b: { ...record(base()), id: "t-2" } },
		],
	])
}
