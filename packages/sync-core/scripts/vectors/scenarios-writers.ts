import type { Definition } from "./scenario-definition"
import {
	baseStart,
	C_OLD,
	clockAt,
	deviceOf,
	FIVE,
	headAt,
	NOW_MS,
	pullOf,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T9 row: a writer who deletes in bulk in one pull. */
export function writerScenarios(): Definition[] {
	const mass = builderFor("t9-mass-delete-held")
	const head = headAt("ana-bo", 1)
	const deletedAt = clockAt(NOW_MS - 30_000, deviceOf("bo"))
	return [
		{
			id: "t9-mass-delete-held",
			threat: "T9",
			description:
				"A writer deletes most of a space's records in one pull. The device holds that writer's changes for approval, and applies a single edit from the owner that arrives in the same pull.",
			start: baseStart({ records: FIVE }),
			steps: [
				pullOf([
					mass.change({
						by: "bo",
						seq: 5,
						head,
						id: "t1",
						fields: { amount: [100, C_OLD], memo: ["m1", C_OLD], deleted: [true, deletedAt] },
					}),
					mass.change({
						by: "bo",
						seq: 6,
						head,
						id: "t2",
						fields: { amount: [200, C_OLD], memo: ["m2", C_OLD], deleted: [true, deletedAt] },
					}),
					mass.change({
						by: "ana",
						seq: 7,
						head,
						id: "t3",
						fields: {
							amount: [300, C_OLD],
							memo: ["m3 edited", clockAt(NOW_MS - 30_000, deviceOf("ana"))],
						},
					}),
				]),
			],
			verdicts: [
				[
					{ verdict: "held", seq: 5 },
					{ verdict: "held", seq: 6 },
					{ verdict: "applied", seq: 7 },
				],
			],
			keeps: ["t1", "t2", "t4", "t5"],
		},
	]
}
