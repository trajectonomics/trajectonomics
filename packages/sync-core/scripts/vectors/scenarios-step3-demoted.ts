import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, logStep, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/**
 * The T9 row of step 3 (#1554, item 9). A candidate counts as a `restore` only when `checkCause` passes it
 * against the log as it is when the sync settles: an admin demoted mid-sync loses the exemption for the
 * changes still buffered, while the restores already settled stand.
 */
export function demotedAdminScenarios(): Definition[] {
	const head = headAt("ana-al", 1)
	const b = builderFor("t9-restore-from-demoted-admin")
	const restore = (seq: number, id: string, amount: number) =>
		b.change({
			by: "al",
			seq,
			head,
			id,
			fields: txnFields(amount, "restored", NOW_MS - 30_000, "al"),
			cause: "restore",
		})
	return [
		{
			id: "t9-restore-from-demoted-admin",
			threat: "T9",
			description:
				"al is an admin, so his whole-sync restores of t1 and t2 pass checkCause, skip the hold and apply (step 0). His restores of t3 and t4 arrive on a page with more to come and wait in the open sync (step 1). A log then demotes al to a writer (step 2). When the last page settles the sync (step 3), checkCause runs against that log: al no longer administers, so the buffered restores count toward the hold like any change, and two of them over five records are held. Without checking the cause at settle, the demoted admin's buffered restores would still skip the hold and apply. The settled restores stand: t1 and t2 are restored, and t3, t4 and t5 are kept at their start versions.",
			start: baseStart({ log: { log: "ana-al" }, records: FIVE }),
			steps: [
				pullOf([restore(5, "t1", 1100), restore(6, "t2", 1200)]),
				{
					relay: "pull",
					response: {
						changes: [restore(7, "t3", 1300), restore(8, "t4", 1400)],
						cursor: 8,
						more: true,
					},
				},
				logStep("scenario-al-demoted"),
				{ relay: "pull", response: { changes: [], cursor: 8, more: false } },
			],
			verdicts: [
				[
					{ verdict: "applied", seq: 5 },
					{ verdict: "applied", seq: 6 },
				],
				[],
				[{ verdict: "applied" }],
				[
					{ verdict: "held", seq: 7 },
					{ verdict: "held", seq: 8 },
				],
			],
			keeps: ["t3", "t4", "t5"],
		},
	]
}
