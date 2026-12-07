import { at, base, LAPTOP, PHONE, record, withField } from "./merge-fixtures"
import { casesOf } from "./ops"

/** The tie-break vectors: the counter, the device id, equal clocks with equal or different values, and conflicts (ADR 0006, decision 5). */
export async function mergeTieCases() {
	return casesOf([
		[
			"a merge decided by the counter: at one millisecond the higher counter wins over a greater device id",
			"merge-records",
			{
				a: record(withField("amount", "150.00", at(10, 1, PHONE))),
				b: record(withField("amount", "100.00", at(10, 0, LAPTOP))),
			},
			"Both clocks are at millisecond 10. The counter is compared before the device id, so counter 1 wins even though the laptop's device id (fedc...) is the greater. The winner is 150.00 and no conflict is reported.",
		],
		[
			"a merge decided by the device id: at one millisecond and counter the greater device id wins",
			"merge-records",
			{
				a: record(withField("amount", "100.00", at(10, 0, PHONE))),
				b: record(withField("amount", "200.00", at(10, 0, LAPTOP))),
			},
			"Same millisecond and counter, so the device id decides: fedc... is greater than 0123..., so the laptop's 200.00 wins.",
		],
		[
			"an equal-clock tie whose deep values differ only in key order is not a conflict",
			"merge-records",
			{
				a: record({
					...base(),
					meta: [{ x: { b: 2, a: [1, { d: null, c: true }] }, y: "s" }, at(7, 0, PHONE)],
				}),
				b: record({
					...base(),
					meta: [{ y: "s", x: { a: [1, { c: true, d: null }], b: 2 } }, at(7, 0, PHONE)],
				}),
			},
			"The two meta values have the same canonical JSON, because JCS sorts keys. So no conflict is reported. The merge keeps the first side's value; key order is not part of a value.",
		],
		[
			"an equal-clock tie with two deep values keeps the greater canonical JSON, and reports the field",
			"merge-records",
			{
				a: record(withField("meta", { x: 10 }, at(7, 0, PHONE))),
				b: record(withField("meta", { x: 9 }, at(7, 0, PHONE))),
			},
			"Canonical JSON is compared as text: '{\"x\":9}' is greater than '{\"x\":10}', because '9' sorts after '1'. So {\"x\":9} wins even though 9 is smaller, and meta is listed as a conflict.",
		],
		[
			"the same tie merged the other way round gives the same value",
			"merge-records",
			{
				a: record(withField("meta", { x: 9 }, at(7, 0, PHONE))),
				b: record(withField("meta", { x: 10 }, at(7, 0, PHONE))),
			},
			"The mirror of the previous case: merging in the other order must give the same value, so the merge is commutative (ADR 0006, decision 5).",
		],
		[
			"an equal-clock tie is decided by UTF-8 byte order, not UTF-16: an astral character beats a BMP one",
			"merge-records",
			{
				a: record(withField("memo", "Ａ", at(7, 0, PHONE))),
				b: record(withField("memo", "😀", at(7, 0, PHONE))),
			},
			"Canonical JSON '\"Ａ\"' starts with bytes 22 EF BC A1, and '\"😀\"' starts with 22 F0 9F 98 80. F0 > EF, so the emoji wins. JavaScript's < compares UTF-16 code units (0xFF21 > 0xD83D) and would pick Ａ, which is why the merge orders by UTF-8 bytes as Rust's str does.",
		],
	])
}
