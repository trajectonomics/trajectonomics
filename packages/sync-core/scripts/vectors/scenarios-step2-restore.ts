import { fixedHex } from "./helpers"
import type { Definition } from "./scenario-definition"
import {
	baseStart,
	clockAt,
	deviceOf,
	FIVE,
	headAt,
	NOW_MS,
	pullOf,
	txnFields,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const DAY_MS = 86_400_000

/** A delete: the change sets `deleted` at a clock of its own. */
const deleteFields = (by: string) => ({ deleted: [true, clockAt(NOW_MS - 30_000, deviceOf(by))] })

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
				"The relay is restored from a backup and answers under a new storage generation, so its seqs and cursors are behind the device's. The device starts its sync again from seq 0 and drops its open state, including the clock-ahead change quarantined in step 1, whose seq names another change now (steps 2 and 3). An older version of a record and a create still apply. The restart is not a first pull, so the hold applies: two deletes over seven records are held (step 4). Nothing the restored relay lacks is read as deleted.",
			start: baseStart({ records: FIVE }),
			steps: [
				{ relay: "generation", generation: generation1 },
				pullOf([
					restored.change({
						by: "bo",
						seq: 5,
						head,
						id: "t9",
						fields: txnFields(900, "later", NOW_MS + 2 * DAY_MS, "bo"),
					}),
					restored.honest(6, "bo", head, { id: "t6" }),
				]),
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
				[
					{ verdict: "refused", seq: 5, problem: "clock-ahead" },
					{ verdict: "applied", seq: 6 },
				],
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
