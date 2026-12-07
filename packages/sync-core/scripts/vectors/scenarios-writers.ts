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
	txnFields,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T9 and T10 rows: a writer who deletes in bulk, and a clock stamped far ahead. */
export function writerScenarios(): Definition[] {
	const mass = builderFor("t9-mass-delete-held")
	const ahead = builderFor("t10-clock-ahead")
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
		{
			id: "t10-clock-ahead",
			threat: "T10",
			description:
				"A writer stamps a field with a clock more than 24 hours ahead of the device, so nobody could edit it again. The device refuses that change, and accepts a clock exactly 24 hours ahead.",
			start: baseStart(),
			steps: [
				pullOf([
					ahead.change({
						by: "bo",
						seq: 5,
						head,
						id: "t1",
						fields: {
							amount: [1500, clockAt(NOW_MS + 86_400_001, deviceOf("bo"))],
							memo: ["rice", C_OLD],
						},
					}),
					ahead.change({
						by: "bo",
						seq: 6,
						head,
						id: "t3",
						fields: txnFields(700, "coffee", NOW_MS + 86_400_000, "bo"),
					}),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "clock-ahead" },
					{ verdict: "applied", seq: 6 },
				],
			],
			keeps: ["t1", "t2"],
		},
	]
}
