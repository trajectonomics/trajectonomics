import type { Definition } from "./scenario-definition"
import { baseStart, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const DAY_MS = 86_400_000

/** The T10 row: a recheck releases a quarantined change once its clock is within a day, and a page never does. */
export function releaseScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const released = builderFor("t10-clock-ahead-released")
	return [
		{
			id: "t10-clock-ahead-released",
			threat: "T10",
			description:
				"A writer stamps a record's clock two days ahead, so that nobody could edit it again. The device quarantines that change (step 0 refuses it as clock-ahead) and keeps it. A recheck while the clock is still too far ahead releases nothing (step 1), and a later page does not release it even when its clock is now within a day (step 3). Only a recheck releases it, once the device's clock has moved within 24 hours (step 4).",
			start: baseStart(),
			steps: [
				pullOf([
					released.change({
						by: "bo",
						seq: 5,
						head,
						id: "t9",
						fields: txnFields(900, "later", NOW_MS + 2 * DAY_MS, "bo"),
					}),
					released.honest(6, "bo", head),
				]),
				{ client: "recheck" },
				{ client: "time", nowMs: NOW_MS + DAY_MS + 3_600_000 },
				pullOf([released.honest(7, "bo", head, { id: "t4" })]),
				{ client: "recheck" },
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "clock-ahead" },
					{ verdict: "applied", seq: 6 },
				],
				[],
				[],
				[{ verdict: "applied", seq: 7 }],
				[{ verdict: "applied", seq: 5 }],
			],
			keeps: ["t1", "t2"],
		},
	]
}
