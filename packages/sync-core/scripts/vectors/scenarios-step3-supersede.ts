import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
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
				"A writer sends three changes whose clocks are two days ahead, so the device refuses all three as clock-ahead and quarantines them (step 0). The relay then holds a newer on-time change for the first record, which the device applies, and a forged change for the second record, which the device refuses as bad-signature (step 1): each supersedes the quarantined change for its blind id, so those copies are dropped with no verdict, even the forged one, because every change the relay sends is its current version. When time catches up and a recheck runs (steps 2-3), only the third record's quarantined change is released and applied, as the control. Without supersede, the first record's quarantined change would also apply at the recheck, and the first record would end as 900 ahead, a version the relay no longer holds. Without supersede by a refused change, the second record's quarantined change would apply, and it would be created from a version the relay replaced.",
			start: baseStart({ records: FIVE }),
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
					quarantined.change({
						by: "bo",
						seq: 7,
						head,
						id: "t7",
						fields: txnFields(700, "ahead", NOW_MS + 2 * DAY_MS, "bo"),
					}),
				]),
				pullOf([
					quarantined.change({
						by: "bo",
						seq: 8,
						head,
						id: "t9",
						fields: txnFields(950, "fixed", NOW_MS - 30_000, "bo"),
					}),
					quarantined.change({
						by: "bo",
						signer: "relay",
						seq: 9,
						head,
						id: "t8",
						fields: txnFields(850, "forged", NOW_MS - 30_000, "bo"),
					}),
				]),
				{ client: "time", nowMs: NOW_MS + DAY_MS + 3_600_000 },
				{ client: "recheck" },
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "clock-ahead" },
					{ verdict: "refused", seq: 6, problem: "clock-ahead" },
					{ verdict: "refused", seq: 7, problem: "clock-ahead" },
				],
				[
					{ verdict: "applied", seq: 8 },
					{ verdict: "refused", seq: 9, problem: "bad-signature" },
				],
				[],
				[{ verdict: "applied", seq: 7 }],
			],
			keeps: ["t1", "t2", "t3", "t4", "t5"],
		},
	]
}
