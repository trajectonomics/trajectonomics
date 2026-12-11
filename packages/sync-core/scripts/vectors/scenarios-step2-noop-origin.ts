import type { Definition } from "./scenario-definition"
import { baseStart, FIVE, headAt, NOW_MS, pullOf, txnFields } from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

const builder = builderFor("t9-noop-cannot-steal-origin")

function pair(
	ids: readonly [string, string],
	by: string,
	seq: number,
	head: string,
	fields: readonly [ReturnType<typeof txnFields>, ReturnType<typeof txnFields>],
	extra: { readonly signer?: string; readonly cause?: number } = {},
) {
	return ids.map((id, i) =>
		builder.change({ by, seq: seq + i, head, id, ...extra, fields: fields[i]! }),
	)
}

/**
 * A writer whose signing key was rotated cannot hijack another member's records by sending unchanged copies
 * at an old head and then claiming `cause: <key-change n>` to bypass the mass-change hold. An unchanged merge
 * without a verified numeric cause leaves each record's origin untouched, while the writer's own records
 * created before the key-change still re-sign cleanly.
 */
export function noopOriginScenarios(): Definition[] {
	const head1 = headAt("scenario-bo-rekeyed", 1)
	const head2 = headAt("scenario-bo-rekeyed", 2)
	const anaFields = [
		txnFields(600, "ana t6", NOW_MS - 40_000, "ana"),
		txnFields(700, "ana t7", NOW_MS - 40_000, "ana"),
	] as const
	const boAttackFields = [
		txnFields(6000, "bo steals t6", NOW_MS - 30_000, "bo"),
		txnFields(7000, "bo steals t7", NOW_MS - 30_000, "bo"),
	] as const
	const boOwnFields = [
		txnFields(800, "bo t8", NOW_MS - 40_000, "bo"),
		txnFields(900, "bo t9", NOW_MS - 40_000, "bo"),
	] as const
	const boResignFields = [
		txnFields(801, "bo resign t8", NOW_MS - 20_000, "bo"),
		txnFields(901, "bo resign t9", NOW_MS - 20_000, "bo"),
	] as const
	return [
		{
			id: "t9-noop-cannot-steal-origin",
			threat: "T9",
			description:
				"A writer whose key was rotated at entry 2 tries to hijack ana's records by sending unchanged copies of t6 and t7 signed at head 1, then rewriting them at head 2 with cause 2. Because an unchanged merge with no verified cause does not overwrite the record's origin, t6 and t7 still belong to ana and bo's rewrite is held. As an honest control, bo creates t8 and t9 at head 1 and re-signs them at head 2 with cause 2; those apply.",
			start: baseStart({ records: FIVE, log: { log: "scenario-bo-rekeyed" } }),
			steps: [
				pullOf(pair(["t6", "t7"], "ana", 5, head1, anaFields), 6),
				pullOf(pair(["t6", "t7"], "bo", 7, head1, anaFields, { signer: "bo2" }), 8),
				pullOf(pair(["t6", "t7"], "bo", 9, head2, boAttackFields, { signer: "bo2", cause: 2 }), 10),
				pullOf(pair(["t8", "t9"], "bo", 11, head1, boOwnFields, { signer: "bo2" }), 12),
				pullOf(
					pair(["t8", "t9"], "bo", 13, head2, boResignFields, { signer: "bo2", cause: 2 }),
					14,
				),
			],
			verdicts: [
				[
					{ verdict: "applied", seq: 5 },
					{ verdict: "applied", seq: 6 },
				],
				[
					{ verdict: "applied", seq: 7 },
					{ verdict: "applied", seq: 8 },
				],
				[
					{ verdict: "held", seq: 9 },
					{ verdict: "held", seq: 10 },
				],
				[
					{ verdict: "applied", seq: 11 },
					{ verdict: "applied", seq: 12 },
				],
				[
					{ verdict: "applied", seq: 13 },
					{ verdict: "applied", seq: 14 },
				],
			],
			keeps: ["t1", "t2", "t3", "t4", "t5"],
		},
	]
}
