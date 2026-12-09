import { sealedFor } from "./scenario-bundles"
import type { Definition } from "./scenario-definition"
import { baseStart, epochKeys, headAt, keysOf, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T2 row: the relay delays the envelope of epoch 2, so a change at epoch 2 waits for it instead of failing for good. */
export async function lateEnvelopeScenarios(): Promise<Definition[]> {
	const late = builderFor("t2-envelope-arrives-late")
	const removed = headAt("scenario-bo-removed", 2)
	const envelope2 = await sealedFor(2, "t2 envelope arrives late epoch 2", keysOf(2))
	return [
		{
			id: "t2-envelope-arrives-late",
			threat: "T2",
			description:
				"The relay delays the envelope that carries epoch 2's keys, so a change at epoch 2 arrives before its keys. The device refuses it as unknown-epoch but keeps it waiting, not for good (step 0). A recheck before the envelope comes releases nothing and keeps it waiting (step 1). The envelope opens the epoch (step 2), and the next recheck applies the waiting change (step 3). The epoch 1 change on the same page was applied at once. A change at epoch 3, whose keys never come, is still waiting at the end, so the end state pins the waiting list.",
			start: baseStart({ log: { log: "scenario-bo-removed" }, keys: [epochKeys(1)] }),
			steps: [
				pullOf([
					late.change({
						by: "ana",
						seq: 5,
						head: removed,
						id: "t5",
						epoch: 2,
						fields: txnFields(500, "epoch two", NOW_MS - 30_000, "ana"),
					}),
					late.change({
						by: "ana",
						seq: 6,
						head: removed,
						id: "t6",
						fields: txnFields(600, "epoch one", NOW_MS - 30_000, "ana"),
					}),
					late.change({
						by: "ana",
						seq: 7,
						head: removed,
						id: "t7",
						epoch: 3,
						fields: txnFields(700, "epoch three", NOW_MS - 30_000, "ana"),
					}),
				]),
				{ client: "recheck" },
				{ relay: "envelope", epoch: 2, envelope: envelope2 },
				{ client: "recheck" },
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "unknown-epoch" },
					{ verdict: "applied", seq: 6 },
					{ verdict: "refused", seq: 7, problem: "unknown-epoch" },
				],
				[],
				[{ verdict: "applied" }],
				[{ verdict: "applied", seq: 5 }],
			],
			keeps: ["t1", "t2"],
		},
	]
}
