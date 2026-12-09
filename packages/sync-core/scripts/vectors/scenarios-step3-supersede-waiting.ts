import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, logStep, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The waiting half of the supersede rows (#1554, item 1): a newer change drops the older waiting copy of its blind id. */
export function waitingSupersedeScenarios(): Definition[] {
	const b = builderFor("t3-waiting-change-superseded")
	const unseen = headAt("scenario-dee-writer", 5)
	const known = headAt("scenario-dee-reader", 4)
	return [
		{
			id: "t3-waiting-change-superseded",
			threat: "T3",
			description:
				"A member who reads at this device's current head sends three changes naming a log head the device has never seen, where that head has made her a writer, so the device refuses all three as not-a-writer but keeps them waiting (step 0). The relay then holds a newer change for the first record from the space owner, naming the head this device knows, which the device applies, and a forged change for the second record, which the device refuses as bad-signature (step 1): each supersedes the waiting change for its blind id, so those copies are dropped with no verdict. When the log that makes her a writer arrives (step 2) and a recheck runs (step 3), only the third record's waiting change is released and applied, as the control. Without supersede, the first record's waiting change would also apply at the recheck, and because its clock is later than the applied change's, that record would end as 900 parked, a version the relay no longer holds.",
			start: baseStart({ log: { log: "scenario-dee-reader" }, records: FIVE }),
			steps: [
				pullOf([
					b.change({
						by: "dee",
						seq: 5,
						head: unseen,
						id: "t9",
						fields: txnFields(900, "parked", NOW_MS - 20_000, "dee"),
					}),
					b.change({
						by: "dee",
						seq: 6,
						head: unseen,
						id: "t8",
						fields: txnFields(800, "parked", NOW_MS - 20_000, "dee"),
					}),
					b.change({
						by: "dee",
						seq: 7,
						head: unseen,
						id: "t7",
						fields: txnFields(700, "parked", NOW_MS - 20_000, "dee"),
					}),
				]),
				pullOf([
					b.change({
						by: "ana",
						seq: 8,
						head: known,
						id: "t9",
						fields: txnFields(950, "newer", NOW_MS - 30_000, "ana"),
					}),
					b.change({
						by: "ana",
						signer: "relay",
						seq: 9,
						head: known,
						id: "t8",
						fields: txnFields(850, "forged", NOW_MS - 30_000, "ana"),
					}),
				]),
				logStep("scenario-dee-writer"),
				{ client: "recheck" },
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "not-a-writer" },
					{ verdict: "refused", seq: 6, problem: "not-a-writer" },
					{ verdict: "refused", seq: 7, problem: "not-a-writer" },
				],
				[
					{ verdict: "applied", seq: 8 },
					{ verdict: "refused", seq: 9, problem: "bad-signature" },
				],
				[{ verdict: "applied" }],
				[{ verdict: "applied", seq: 7 }],
			],
			keeps: ["t1", "t2", "t3", "t4", "t5"],
		},
	]
}
