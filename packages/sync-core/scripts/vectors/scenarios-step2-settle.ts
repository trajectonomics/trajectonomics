import type { Definition } from "./scenario-definition"
import { baseStart, headAt, logStep, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const DAY_MS = 86_400_000

/**
 * The T7 row of step 2 (#1428). A sync settles each candidate against the log the device holds when the sync
 * ends, so a writer that a log adopted mid-sync removed is refused there (rule 1): not applied, not counted in
 * the hold and not kept waiting.
 */
export function settleScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const removed = builderFor("t7-writer-removed-mid-sync")
	return [
		{
			id: "t7-writer-removed-mid-sync",
			threat: "T7",
			description:
				"The relay buffers a writer's change, then serves a log that removes that writer before the sync's last page. bo's create waits in the sync while the page is not the last, and his clock-ahead create is quarantined (step 0). When the log is adopted, bo holds no writing role at its head (step 1), so when the sync settles, his buffered create is refused for good as not-a-writer: it is not applied, not counted in the hold and not kept waiting. ana's create, sent from another of her devices, applies (step 2). Once the clock catches up, the recheck releases bo's quarantined create and refuses it the same way (steps 3 and 4): a release settles against the log the device holds then.",
			start: baseStart(),
			steps: [
				{
					relay: "pull",
					response: {
						changes: [
							removed.change({
								by: "bo",
								seq: 5,
								head,
								id: "t3",
								fields: txnFields(300, "m3", NOW_MS - 30_000, "bo"),
							}),
							removed.change({
								by: "bo",
								seq: 6,
								head,
								id: "t9",
								fields: txnFields(900, "m9", NOW_MS + 2 * DAY_MS, "bo"),
							}),
						],
						cursor: 6,
						more: true,
					},
				},
				logStep("scenario-bo-removed"),
				pullOf(
					[
						removed.change({
							by: "ana",
							seq: 7,
							head: headAt("scenario-bo-removed", 2),
							id: "t4",
							fields: txnFields(400, "m4", NOW_MS - 30_000, "ana2"),
						}),
					],
					7,
				),
				{ client: "time", nowMs: NOW_MS + DAY_MS + 3_600_000 },
				{ client: "recheck" },
			],
			verdicts: [
				[{ verdict: "refused", seq: 6, problem: "clock-ahead" }],
				[{ verdict: "applied" }],
				[
					{ verdict: "refused", seq: 5, problem: "not-a-writer" },
					{ verdict: "applied", seq: 7 },
				],
				[],
				[{ verdict: "refused", seq: 6, problem: "not-a-writer" }],
			],
			keeps: ["t1", "t2"],
		},
	]
}
