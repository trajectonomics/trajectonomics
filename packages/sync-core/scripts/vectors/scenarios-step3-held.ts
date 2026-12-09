import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The held half of the supersede rows (#1554, item 1): a held change is never superseded, because approving it is the person's decision. */
export function heldScenarios(): Definition[] {
	const b = builderFor("t9-held-change-not-superseded")
	const head = headAt("ana-bo", 1)
	return [
		{
			id: "t9-held-change-not-superseded",
			threat: "T9",
			description:
				"A writer sends two changes over five records, more than 20%, so the device holds both for the person to approve (step 0). The relay then holds a newer change for the first record, which on its own is one change over five records and so is not held and applies (step 1). That newer change does not supersede the held one for the same record: held changes are never superseded, because approving one is the person's decision, so both held changes stay held at the end, where an engine that superseded held changes would hold only the second. The applied newer change is the honest control: it shows the first record moved on without the held copy being dropped.",
			start: baseStart({ records: FIVE }),
			steps: [
				pullOf([
					b.change({
						by: "bo",
						seq: 5,
						head,
						id: "t1",
						fields: txnFields(111, "bo edit", NOW_MS - 30_000, "bo"),
					}),
					b.change({
						by: "bo",
						seq: 6,
						head,
						id: "t2",
						fields: txnFields(222, "bo edit", NOW_MS - 30_000, "bo"),
					}),
				]),
				pullOf([
					b.change({
						by: "bo",
						seq: 7,
						head,
						id: "t1",
						fields: txnFields(333, "bo again", NOW_MS - 20_000, "bo"),
					}),
				]),
			],
			verdicts: [
				[
					{ verdict: "held", seq: 5 },
					{ verdict: "held", seq: 6 },
				],
				[{ verdict: "applied", seq: 7 }],
			],
			keeps: ["t2", "t3", "t4", "t5"],
		},
	]
}
