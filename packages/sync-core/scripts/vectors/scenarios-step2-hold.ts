import type { Definition } from "./scenario-definition"
import {
	baseStart,
	clockAt,
	deviceOf,
	FIVE,
	headAt,
	NOW_MS,
	pullOf,
	txnFields,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T9 row: a writer's mass change, split so that creates come before the deletes, is held as one sync. */
export function holdPageScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const pages = builderFor("t9-creates-wait-for-the-last-page")
	const deleteFields = { deleted: [true, clockAt(NOW_MS - 30_000, deviceOf("bo"))] }
	return [
		{
			id: "t9-creates-wait-for-the-last-page",
			threat: "T9",
			description:
				"A writer splits a mass change over pages: five creates first (step 0), then two deletes and a create by another writer on the last page (step 1). Nothing settles before the page that ends the sync, so the hold sees the whole sync. Creates never count toward the hold, so the denominator is the five records held before the sync: two deletes over five are more than 20%, and all of bo's changes are held as one, its creates with them. The other writer's create applies.",
			start: baseStart({ records: FIVE }),
			steps: [
				{
					relay: "pull",
					response: {
						changes: [5, 6, 7, 8, 9].map((seq) =>
							pages.change({
								by: "bo",
								seq,
								head,
								id: `t${seq + 1}`,
								fields: txnFields(seq * 100, `m${seq + 1}`, NOW_MS - 30_000, "bo"),
							}),
						),
						cursor: 9,
						more: true,
					},
				},
				pullOf(
					[
						pages.change({ by: "bo", seq: 10, head, id: "t1", fields: deleteFields }),
						pages.change({ by: "bo", seq: 11, head, id: "t2", fields: deleteFields }),
						pages.change({
							by: "ana",
							seq: 12,
							head,
							id: "t11",
							fields: txnFields(1100, "m11", NOW_MS - 30_000, "ana"),
						}),
					],
					12,
				),
			],
			verdicts: [
				[],
				[
					{ verdict: "held", seq: 5 },
					{ verdict: "held", seq: 6 },
					{ verdict: "held", seq: 7 },
					{ verdict: "held", seq: 8 },
					{ verdict: "held", seq: 9 },
					{ verdict: "held", seq: 10 },
					{ verdict: "held", seq: 11 },
					{ verdict: "applied", seq: 12 },
				],
			],
			keeps: ["t1", "t2", "t3", "t4", "t5"],
		},
	]
}
