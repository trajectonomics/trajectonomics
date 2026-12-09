import { fixedHex } from "./helpers"
import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"
import { deleteFields, openStateSteps } from "./scenarios-step2-restore-open"

/** The T2 row (ADR 0002, decision 11): a relay restored from a backup answers under a new storage generation. */
export function restoreScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const restored = builderFor("t2-relay-restored-from-backup")
	const generation1 = fixedHex("scenario generation 1", 16)
	const generation2 = fixedHex("scenario generation 2", 16)
	return [
		{
			id: "t2-relay-restored-from-backup",
			threat: "T2",
			description:
				"The relay is restored from a backup and answers under a new storage generation, so its seqs and cursors are behind the device's. The first generation the device sees is only recorded: a page that goes back is still a rollback (step 1). Before the restore the device holds open state of every kind: a quarantined clock-ahead change, a change waiting for epoch 2's keys, two held deletes (step 2) and an open sync (step 3). The new generation (step 4) starts the sync again from seq 0 and drops all of it, because each seq names another change now: the open sync's change never settles (step 5) and the end state has nothing held, quarantined, waiting or pending except what the restored relay serves. An older version of a record and a create still apply (step 5). The restart is not a first pull, so the hold applies: two deletes over seven records are held (step 6). Nothing the restored relay lacks is read as deleted.",
			start: baseStart({ records: FIVE }),
			steps: [
				{ relay: "generation", generation: generation1 },
				pullOf([], 3),
				...openStateSteps(restored, head),
				{ relay: "generation", generation: generation2 },
				pullOf(
					[
						restored.change({
							by: "ana",
							seq: 1,
							head,
							id: "t1",
							fields: txnFields(900, "old", NOW_MS - 10_800_000, "ana"),
						}),
						restored.honest(2, "bo", head, { id: "t7" }),
					],
					2,
				),
				pullOf([
					restored.change({ by: "bo", seq: 3, head, id: "t2", fields: deleteFields("bo") }),
					restored.change({ by: "bo", seq: 4, head, id: "t3", fields: deleteFields("bo") }),
				]),
			],
			verdicts: [
				[],
				[{ verdict: "warned", problem: "rolled-back" }],
				[
					{ verdict: "refused", seq: 5, problem: "clock-ahead" },
					{ verdict: "applied", seq: 6 },
					{ verdict: "refused", seq: 7, problem: "unknown-epoch" },
					{ verdict: "held", seq: 8 },
					{ verdict: "held", seq: 9 },
				],
				[],
				[],
				[
					{ verdict: "applied", seq: 1 },
					{ verdict: "applied", seq: 2 },
				],
				[
					{ verdict: "held", seq: 3 },
					{ verdict: "held", seq: 4 },
				],
			],
			keeps: ["t1", "t2", "t3", "t4", "t5"],
		},
	]
}
