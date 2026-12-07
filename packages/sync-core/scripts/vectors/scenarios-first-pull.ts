import type { JsonObject } from "../../src/index"
import type { Definition } from "./scenario-definition"
import { baseStart, C_OLD, clockAt, deviceOf, FIVE, headAt, NOW_MS } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T9 row's first-pull exemption: it covers the whole first sync, and only that sync. */
export function firstPullScenarios(): Definition[] {
	const build = builderFor("t9-first-pull-exempt-once")
	const head = headAt("ana-bo", 1)
	const deletedAt = clockAt(NOW_MS - 30_000, deviceOf("bo"))
	const deletes = (seq: number, n: number) =>
		build.change({
			by: "bo",
			seq,
			head,
			id: `t${n}`,
			fields: { amount: [n * 100, C_OLD], memo: [`m${n}`, C_OLD], deleted: [true, deletedAt] },
		})
	const page = (changes: JsonObject[], cursor: number, more: boolean) => ({
		relay: "pull" as const,
		response: { changes, cursor, more },
	})
	return [
		{
			id: "t9-first-pull-exempt-once",
			threat: "T9",
			description:
				"A device's first sync of a space holds nothing, even across pages, because it has nothing to lose yet. The exemption ends with that sync: a writer's mass delete in the next sync is held.",
			start: baseStart({ records: FIVE, firstPull: true }),
			steps: [
				page([build.honest(5, "bo", head, { id: "t6" })], 5, true),
				page([deletes(6, 1), deletes(7, 2)], 7, false),
				page([deletes(8, 3), deletes(9, 4)], 9, false),
			],
			verdicts: [
				[],
				[
					{ verdict: "applied", seq: 5 },
					{ verdict: "applied", seq: 6 },
					{ verdict: "applied", seq: 7 },
				],
				[
					{ verdict: "held", seq: 8 },
					{ verdict: "held", seq: 9 },
				],
			],
			keeps: ["t3", "t4", "t5"],
		},
	]
}
