import type { Definition } from "./scenario-definition"
import { baseStart, epochKeys, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const coffee = (by: string) => txnFields(700, "coffee", NOW_MS - 30_000, by)

/** The T4 and T7 rows: a writer that swaps a key, and a removed member that writes at an old head. */
export function memberScenarios(): Definition[] {
	const swap = builderFor("t4-key-swapped-by-writer")
	const removed = builderFor("t7-removed-member-old-head")
	const removedStart = {
		log: { log: "scenario-bo-removed" },
		keys: [epochKeys(1), epochKeys(2)],
	}
	return [
		{
			id: "t4-key-swapped-by-writer",
			threat: "T4",
			description:
				"A writer rewrites another member's public key in the membership log, so it can sign as that member. The device refuses the entry, because only an admin may change a key, and refuses the change signed with the swapped key.",
			start: baseStart({ log: { log: "scenario-ana-bo-cam" } }),
			steps: [
				{ relay: "log", entries: { log: "scenario-writer-swaps-key" } },
				pullOf([
					swap.change({
						by: "cam",
						signer: "cam-evil",
						seq: 5,
						head: headAt("scenario-ana-bo-cam", 2),
						id: "t3",
						fields: coffee("cam"),
					}),
					swap.honest(6, "cam", headAt("scenario-ana-bo-cam", 2)),
				]),
			],
			verdicts: [
				[{ verdict: "refused", problem: "forbidden" }],
				[
					{ verdict: "refused", seq: 5, problem: "bad-signature" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
		{
			id: "t7-removed-member-old-head",
			threat: "T7",
			description:
				"A removed member sends a change at an epoch it had, citing the log head from when it was still a member. The device checks the author against its current log, so the change is refused.",
			start: baseStart(removedStart),
			steps: [
				pullOf([
					removed.change({
						by: "bo",
						seq: 5,
						head: headAt("scenario-bo-removed", 1),
						id: "t3",
						fields: txnFields(700, "coffee", NOW_MS - 30_000, "bo"),
					}),
					removed.honest(6, "ana", headAt("scenario-bo-removed", 2), { epoch: 2 }),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "not-a-writer" },
					{ verdict: "applied", seq: 6 },
				],
			],
		},
	]
}
