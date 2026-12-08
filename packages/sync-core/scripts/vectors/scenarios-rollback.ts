import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T3 rows that serve older versions: a whole page rolled back, and one older record. */
export function rollbackScenarios(): Definition[] {
	const rolled = builderFor("t3-seq-rolled-back")
	const older = builderFor("t3-older-record-version")
	const head = headAt("ana-bo", 1)
	const oldT1 = (amount: number, seq: number) =>
		rolled.change({
			by: "bo",
			seq,
			head,
			id: "t1",
			fields: txnFields(amount, "old", NOW_MS - 10_800_000, "bo"),
		})
	return [
		{
			id: "t3-seq-rolled-back",
			threat: "T3",
			description:
				"The relay serves pages that roll the device's seq back: older changes with a cursor behind the highest seq the device has seen, then an empty page with that cursor, then an older change under a cursor ahead of it. The device warns on each, changes nothing and keeps its highest seq, and accepts the next page once it moves forward.",
			start: baseStart({ highestSeq: 8 }),
			steps: [
				pullOf([oldT1(900, 3), oldT1(950, 4)], 4),
				pullOf([], 4),
				pullOf([oldT1(900, 3)], 9),
				pullOf([rolled.honest(9, "bo", head)]),
			],
			verdicts: [
				[{ verdict: "warned", problem: "rolled-back" }],
				[{ verdict: "warned", problem: "rolled-back" }],
				[{ verdict: "warned", problem: "rolled-back" }],
				[{ verdict: "applied", seq: 9 }],
			],
			keeps: ["t1", "t2"],
		},
		{
			id: "t3-older-record-version",
			threat: "T3",
			description:
				"The relay serves an older version of a record that a device already holds, from a writer. The device merges it field by field and keeps the newer clock, so the record stays as it was. The space holds five records, so one change stays under the mass-change hold.",
			start: baseStart({ records: FIVE }),
			steps: [
				pullOf([
					older.change({
						by: "bo",
						seq: 5,
						head,
						id: "t1",
						fields: txnFields(900, "old", NOW_MS - 10_800_000, "bo"),
					}),
				]),
			],
			verdicts: [[{ verdict: "applied", seq: 5 }]],
			keeps: ["t1", "t2"],
		},
	]
}
