import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, NOW_MS, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"
import { deleteFields } from "./scenarios-step2-restore-open"

const DAY_MS = 86_400_000

/** The recheck row of item 5a (#1554): a recheck inside the first sync keeps the first-pull exemption. */
export function exemptionScenarios(): Definition[] {
	const exempt = builderFor("t9-recheck-keeps-first-pull-exemption")
	const head = headAt("ana-bo", 1)
	const del = (seq: number, id: string) =>
		exempt.change({ by: "bo", seq, head, id, fields: deleteFields("bo") })
	return [
		{
			id: "t9-recheck-keeps-first-pull-exemption",
			threat: "T9",
			description:
				"A device's first sync is exempt from the hold, and a recheck in the middle of that sync does not spend the exemption. A clock-ahead change is quarantined on a page that says more is coming (step 0); once time catches up, a recheck applies it, still inside the first sync (steps 1-2). The page that ends the first sync carries two deletes, and they are applied under the exemption (step 3). The next sync's two deletes are held (step 4). If a recheck cleared the first-pull flag, step 3's deletes would be held instead of applied.",
			start: baseStart({ records: FIVE, firstPull: true, highestSeq: 0 }),
			steps: [
				{
					relay: "pull",
					response: {
						changes: [
							exempt.change({
								by: "bo",
								seq: 1,
								head,
								id: "t9",
								fields: txnFields(900, "ahead", NOW_MS + 2 * DAY_MS, "bo"),
							}),
						],
						cursor: 1,
						more: true,
					},
				},
				{ client: "time", nowMs: NOW_MS + DAY_MS + 3_600_000 },
				{ client: "recheck" },
				{
					relay: "pull",
					response: { changes: [del(2, "t1"), del(3, "t2")], cursor: 3, more: false },
				},
				{
					relay: "pull",
					response: { changes: [del(4, "t3"), del(5, "t4")], cursor: 5, more: false },
				},
			],
			verdicts: [
				[{ verdict: "refused", seq: 1, problem: "clock-ahead" }],
				[],
				[{ verdict: "applied", seq: 1 }],
				[
					{ verdict: "applied", seq: 2 },
					{ verdict: "applied", seq: 3 },
				],
				[
					{ verdict: "held", seq: 4 },
					{ verdict: "held", seq: 5 },
				],
			],
			keeps: ["t3", "t4", "t5"],
		},
	]
}
