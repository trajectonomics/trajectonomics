import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, logStep, pullOf } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"
import { deleteFields } from "./scenarios-step2-restore-open"

/**
 * The T7 row of step 3 (#1554, item 6). Approval takes the held changes in seq order against the log the
 * device holds now: a held change whose author still writes applies, and one whose author was removed
 * since the hold is refused as `not-a-writer` and leaves the hold unapplied.
 */
export function approveScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const b = builderFor("t7-held-change-author-removed")
	return [
		{
			id: "t7-held-change-author-removed",
			threat: "T7",
			description:
				"Two writers each delete two of five records in one sync, so the hold keeps all four changes (step 0). A log then removes bo while his deletes are still held (step 1). The person approves (step 2): ana's deletes apply, but bo's are refused as not-a-writer, because approval checks each held change's author against the log head the device holds now, exactly as settling does. Without that check at approve, bo's deletes would apply too, and a writer removed after his outright mass change was held would still delete t3 and t4 on this device. The hold ends empty either way: t1 and t2 are deleted, and t3, t4 and t5 are kept at their start versions.",
			start: baseStart({ records: FIVE }),
			steps: [
				pullOf([
					b.change({ by: "ana", seq: 5, head, id: "t1", fields: deleteFields("ana2") }),
					b.change({ by: "ana", seq: 6, head, id: "t2", fields: deleteFields("ana2") }),
					b.change({ by: "bo", seq: 7, head, id: "t3", fields: deleteFields("bo") }),
					b.change({ by: "bo", seq: 8, head, id: "t4", fields: deleteFields("bo") }),
				]),
				logStep("scenario-bo-removed"),
				{ client: "approve" },
			],
			verdicts: [
				[
					{ verdict: "held", seq: 5 },
					{ verdict: "held", seq: 6 },
					{ verdict: "held", seq: 7 },
					{ verdict: "held", seq: 8 },
				],
				[{ verdict: "applied" }],
				[
					{ verdict: "applied", seq: 5 },
					{ verdict: "applied", seq: 6 },
					{ verdict: "refused", seq: 7, problem: "not-a-writer" },
					{ verdict: "refused", seq: 8, problem: "not-a-writer" },
				],
			],
			keeps: ["t3", "t4", "t5"],
		},
	]
}
