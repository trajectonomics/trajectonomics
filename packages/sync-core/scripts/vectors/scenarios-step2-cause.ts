import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/**
 * The T9 row of step 2 (#1428). A change's cause skips the mass-change hold only when the device's log says so
 * (rule 2): a writer's restore and a numeric cause the device cannot check are counted toward the hold, and the
 * owner's restore is honoured.
 */
export function causeScenarios(): Definition[] {
	const head = headAt("ana-bo", 1)
	const fake = builderFor("t9-fake-cause-held")
	return [
		{
			id: "t9-fake-cause-held",
			threat: "T9",
			description:
				"A writer claims a cause the device cannot honour, and the owner claims one it can. bo is a writer, not an owner or admin, so his restore is fake: checkCause refuses it, and his two changes count toward the hold, which holds him (step 0). A numeric cause is never honoured by a device that cannot check its log entry, so his next two changes count too and are held (step 1). The owner's restore is genuine: ana, on another of her devices, sends two restores that skip the hold and apply (step 2). The changes set new values at a clock after the device's last edit, so only the hold decides what applies.",
			start: baseStart({ records: FIVE }),
			steps: [
				pullOf(
					[
						fake.change({
							by: "bo",
							seq: 5,
							head,
							id: "t1",
							fields: txnFields(1100, "bo t1", NOW_MS - 30_000, "bo"),
							cause: "restore",
						}),
						fake.change({
							by: "bo",
							seq: 6,
							head,
							id: "t2",
							fields: txnFields(1200, "bo t2", NOW_MS - 30_000, "bo"),
							cause: "restore",
						}),
					],
					6,
				),
				pullOf(
					[
						fake.change({
							by: "bo",
							seq: 7,
							head,
							id: "t3",
							fields: txnFields(1300, "bo t3", NOW_MS - 30_000, "bo"),
							cause: 1,
						}),
						fake.change({
							by: "bo",
							seq: 8,
							head,
							id: "t4",
							fields: txnFields(1400, "bo t4", NOW_MS - 30_000, "bo"),
							cause: 1,
						}),
					],
					8,
				),
				pullOf(
					[
						fake.change({
							by: "ana",
							seq: 9,
							head,
							id: "t1",
							fields: txnFields(1500, "ana t1", NOW_MS - 30_000, "ana2"),
							cause: "restore",
						}),
						fake.change({
							by: "ana",
							seq: 10,
							head,
							id: "t5",
							fields: txnFields(1600, "ana t5", NOW_MS - 30_000, "ana2"),
							cause: "restore",
						}),
					],
					10,
				),
			],
			verdicts: [
				[
					{ verdict: "held", seq: 5 },
					{ verdict: "held", seq: 6 },
				],
				[
					{ verdict: "held", seq: 7 },
					{ verdict: "held", seq: 8 },
				],
				[
					{ verdict: "applied", seq: 9 },
					{ verdict: "applied", seq: 10 },
				],
			],
			keeps: ["t2", "t3", "t4"],
		},
	]
}
