import { sealedFor } from "./scenario-bundles"
import type { Definition } from "./scenario-definition"
import { baseStart, epochKeys, headAt, keysOf, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const DAY_MS = 86_400_000

/** The recheck row of item 2 (#1554): a waiting change that turns clock-ahead on a recheck leaves with no verdict. */
export async function recheckScenarios(): Promise<Definition[]> {
	const turned = builderFor("t10-waiting-change-turns-clock-ahead")
	const removed = headAt("scenario-bo-removed", 2)
	const envelope2 = await sealedFor(2, "t10 waiting change turns clock ahead epoch 2", keysOf(2))
	return [
		{
			id: "t10-waiting-change-turns-clock-ahead",
			threat: "T10",
			description:
				"The relay delays epoch 2's envelope, so two epoch-2 changes are refused as unknown-epoch but kept waiting (step 0). The envelope arrives (step 1). At the next recheck (step 2) the on-time change applies, while the change whose clock is two days ahead moves to the quarantine with no verdict: a recheck verdicts only a change that leaves the parked state for good, and this one only moved from waiting to the quarantine. The scenario ends there, so the end state pins that seq 5 is quarantined and nothing is waiting, which tells quarantined from kept waiting. A release from the quarantine is already pinned by t10-clock-ahead-released.",
			start: baseStart({ log: { log: "scenario-bo-removed" }, keys: [epochKeys(1)] }),
			steps: [
				pullOf([
					turned.change({
						by: "ana",
						seq: 5,
						head: removed,
						id: "t9",
						epoch: 2,
						fields: txnFields(900, "ahead", NOW_MS + 2 * DAY_MS, "ana"),
					}),
					turned.change({
						by: "ana",
						seq: 6,
						head: removed,
						id: "t8",
						epoch: 2,
						fields: txnFields(800, "on time", NOW_MS - 30_000, "ana"),
					}),
				]),
				{ relay: "envelope", epoch: 2, envelope: envelope2 },
				{ client: "recheck" },
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "unknown-epoch" },
					{ verdict: "refused", seq: 6, problem: "unknown-epoch" },
				],
				[{ verdict: "applied" }],
				[{ verdict: "applied", seq: 6 }],
			],
			keeps: ["t1", "t2"],
		},
	]
}
