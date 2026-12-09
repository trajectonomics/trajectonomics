import { signDeletionNotice } from "../../src/deletion"
import { fromHex } from "../../src/index"
import { seedOf } from "./log-people"
import type { Definition } from "./scenario-definition"
import { baseStart, headAt, NOW_MS, pullOf, SPACE_ID, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/**
 * The T2 row of step 2 (#1428): a relay that keeps serving a space its owner deleted. Once the owner's
 * notice is accepted (step 0), a pull (step 1) and a log (step 3) are only warned `space-deleted` and
 * change nothing, and a local edit (step 2) is refused — the space has ended.
 */
export function afterDeletionScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const notice = signDeletionNotice({
		spaceId: fromHex(SPACE_ID),
		logHead: fromHex(head),
		ed25519Seed: seedOf("ana"),
	})
	const bo = builderFor("t2-pull-after-owner-deletion")
	return [
		{
			id: "t2-pull-after-owner-deletion",
			threat: "T2",
			description:
				"A relay that keeps serving a space its owner deleted. The owner's deletion notice over the current log head is accepted at step 0 and clears the space's records. At step 1 the relay still serves bo's changes (seq 5 creating t3 and seq 6 changing t1): the device takes them no further, warns `space-deleted` and changes nothing, so no record comes back and `highestSeq` stays at 4. At step 2 a local edit is refused `space-deleted`: the person cannot write into the ended space. At step 3 a membership log is likewise warned `space-deleted` and changes nothing.",
			start: baseStart(),
			steps: [
				{ relay: "deletion", notice },
				pullOf(
					[
						bo.honest(5, "bo", head),
						bo.change({
							by: "bo",
							seq: 6,
							head,
							id: "t1",
							fields: txnFields(1600, "changed", NOW_MS - 30_000, "bo"),
						}),
					],
					6,
				),
				{ client: "edit", type: "transaction", id: "t1", field: "memo", value: "after" },
				{ relay: "log", entries: { log: "ana-bo" } },
			],
			verdicts: [
				[{ verdict: "applied" }],
				[{ verdict: "warned", problem: "space-deleted" }],
				[{ verdict: "refused", problem: "space-deleted" }],
				[{ verdict: "warned", problem: "space-deleted" }],
			],
			clears: true,
		},
	]
}
