import type { Definition } from "./scenario-definition"
import { baseStart, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const DAY_MS = 86_400_000

/** The supersede rows (#1554, item 1): a newer change drops the older waiting or quarantined copy of its blind id. */
export function supersedeScenarios(): Definition[] {
	const quarantined = builderFor("t10-quarantined-change-superseded")
	const head = headAt("ana-bo", 1)
	return [
		{
			id: "t10-quarantined-change-superseded",
			threat: "T10",
			description:
				"A writer sends two changes whose clocks are two days ahead, so the device refuses both as clock-ahead and quarantines them (step 0). The relay then holds a newer on-time change for the first record, and the device applies it (step 1): that change supersedes the quarantined one for the same blind id, so the quarantined copy is dropped with no verdict. When time catches up and a recheck runs (steps 2-3), only the second record's quarantined change is released and applied. Without supersede, the first record's quarantined change would also apply at the recheck, and the device would end holding a version the relay no longer holds.",
			start: baseStart(),
			steps: [
				pullOf([
					quarantined.change({
						by: "bo",
						seq: 5,
						head,
						id: "t9",
						fields: txnFields(900, "ahead", NOW_MS + 2 * DAY_MS, "bo"),
					}),
					quarantined.change({
						by: "bo",
						seq: 6,
						head,
						id: "t8",
						fields: txnFields(800, "ahead", NOW_MS + 2 * DAY_MS, "bo"),
					}),
				]),
				pullOf([
					quarantined.change({
						by: "bo",
						seq: 7,
						head,
						id: "t9",
						fields: txnFields(950, "fixed", NOW_MS - 30_000, "bo"),
					}),
				]),
				{ client: "time", nowMs: NOW_MS + DAY_MS + 3_600_000 },
				{ client: "recheck" },
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "clock-ahead" },
					{ verdict: "refused", seq: 6, problem: "clock-ahead" },
				],
				[{ verdict: "applied", seq: 7 }],
				[],
				[{ verdict: "applied", seq: 6 }],
			],
			keeps: ["t1", "t2"],
		},
	]
}
