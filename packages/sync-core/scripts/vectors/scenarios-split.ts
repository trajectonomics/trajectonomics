import type { Definition } from "./scenario-definition"
import { baseStart, C_OLD, clockAt, deviceOf, FIVE, headAt, NOW_MS } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T9 row that splits a mass delete over pages, so that no one page crosses the hold. */
export function splitScenarios(): Definition[] {
	const split = builderFor("t9-mass-delete-split-pages")
	const head = headAt("ana-bo", 1)
	const deletedAt = clockAt(NOW_MS - 30_000, deviceOf("bo"))
	return [
		{
			id: "t9-mass-delete-split-pages",
			threat: "T9",
			description:
				"A writer splits a mass delete across pages so no single page crosses the threshold. The device counts one author's changes over the whole sync, so it still holds them.",
			start: baseStart({ records: FIVE }),
			steps: [
				{
					relay: "pull",
					response: {
						changes: [
							split.change({
								by: "bo",
								seq: 5,
								head,
								id: "t1",
								fields: { amount: [100, C_OLD], memo: ["m1", C_OLD], deleted: [true, deletedAt] },
							}),
						],
						cursor: 5,
						more: true,
					},
				},
				{
					relay: "pull",
					response: {
						changes: [
							split.change({
								by: "bo",
								seq: 6,
								head,
								id: "t2",
								fields: { amount: [200, C_OLD], memo: ["m2", C_OLD], deleted: [true, deletedAt] },
							}),
						],
						cursor: 6,
						more: true,
					},
				},
				{
					relay: "pull",
					response: {
						changes: [
							split.change({
								by: "ana",
								seq: 7,
								head,
								id: "t3",
								fields: {
									amount: [300, C_OLD],
									memo: ["m3 edited", clockAt(NOW_MS - 30_000, deviceOf("ana"))],
								},
							}),
						],
						cursor: 7,
						more: false,
					},
				},
			],
			verdicts: [
				[],
				[],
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
