import type { Definition } from "./scenario-definition"
import {
	baseStart,
	epochKeys,
	FIVE,
	headAt,
	logStep,
	NOW_MS,
	pullOf,
	txnFields,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const honest = builderFor("t9-honest-resign-cause")

/** Two changes, to t6 then t7, from one author at one head. */
function pairOf(
	by: string,
	seq: number,
	head: string,
	ms: number,
	amounts: readonly [number, number],
	memo: string,
	extra: { readonly epoch?: number; readonly cause?: number } = {},
) {
	return (["t6", "t7"] as const).map((id, i) =>
		honest.change({
			by,
			seq: seq + i,
			head,
			id,
			...extra,
			fields: txnFields(amounts[i] ?? 0, `${memo} ${id}`, ms, by),
		}),
	)
}

/**
 * The T9 row of step 2 for an honest re-sign (#1553). An owner removes a writer, then re-signs the writer's
 * records with a cause that names the remove entry: the device accepts it, where a replay of the same cause from
 * before the entry is held.
 */
export function resignScenarios(): Definition[] {
	const head1 = headAt("ana-bo", 1)
	const head2 = headAt("scenario-bo-removed", 2)
	const boCreates = pairOf("bo", 5, head1, NOW_MS - 40_000, [600, 700], "bo")
	const replay = pairOf("ana", 7, head1, NOW_MS - 30_000, [6000, 7000], "ana replay", { cause: 2 })
	const resign = pairOf("ana", 9, head2, NOW_MS - 20_000, [6001, 7001], "ana resign", {
		epoch: 2,
		cause: 2,
	})
	return [
		{
			id: "t9-honest-resign-cause",
			threat: "T9",
			description:
				"An owner removes a writer, then re-signs the writer's records with a cause that names the remove entry. bo creates two records at head 1, so their origin is bo at head 1, and creates never count toward the hold. ana removes bo at entry 2 (epoch 2). A replay of the cause from before the entry, signed at head 1, is refused by checkCause (1 < 2), so ana's two changes count toward the hold and are held. The honest re-sign, signed at head 2 with the same cause, is accepted by checkCause (bo's origin is at head 1 < 2, and 2 >= 2), so its two changes are exempt from the hold and apply.",
			start: baseStart({ records: FIVE, keys: [epochKeys(1), epochKeys(2)] }),
			steps: [
				pullOf(boCreates, 6),
				logStep("scenario-bo-removed"),
				pullOf(replay, 8),
				pullOf(resign, 10),
			],
			verdicts: [
				[
					{ verdict: "applied", seq: 5 },
					{ verdict: "applied", seq: 6 },
				],
				[{ verdict: "applied" }],
				[
					{ verdict: "held", seq: 7 },
					{ verdict: "held", seq: 8 },
				],
				[
					{ verdict: "applied", seq: 9 },
					{ verdict: "applied", seq: 10 },
				],
			],
			keeps: ["t1", "t2", "t3", "t4", "t5"],
		},
	]
}
