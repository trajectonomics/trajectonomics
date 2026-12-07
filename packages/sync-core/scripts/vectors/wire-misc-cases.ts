import { toBase64url } from "../../src/index"
import type { Inputs, VectorCase } from "./helpers"
import { fixed } from "./helpers"
import { casesOf } from "./ops"
import { BLIND, CIPHERTEXT_41, SIGNATURE } from "./wire-push-helpers"

const pulled = (seq: number, over: Record<string, unknown> = {}): Record<string, unknown> => ({
	seq,
	blind_id: BLIND,
	epoch: 1,
	author: "acc-ana",
	ciphertext: CIPHERTEXT_41,
	signature: SIGNATURE,
	...over,
})

const pullCases: Array<[string, Inputs, string]> = [
	[
		"pull: a page of 1000",
		{ cursor: 0, limit: 1000 },
		"A page holds at most 1000 changes, so 1000 is valid.",
	],
	[
		"pull: a page of 1001",
		{ cursor: 0, limit: 1001 },
		"1001 is over the page limit: bad-limit at limit.",
	],
	[
		"pull: a page of 0",
		{ cursor: 0, limit: 0 },
		"A page holds at least one change: bad-limit at limit.",
	],
	["pull: one change after 42", { cursor: 42, limit: 1 }, "A single change from cursor 42. Valid."],
	[
		"pull: a negative cursor",
		{ cursor: -1, limit: 1 },
		"A cursor is a non-negative safe integer: bad-integer at cursor.",
	],
]

const responseCases: Array<[string, Inputs, string]> = [
	[
		"pull response: one change at seq 1",
		{ changes: [pulled(1)], cursor: 1, more: false },
		"One change, cursor at its seq. Valid.",
	],
	[
		"pull response: a page of 1001 changes",
		{ changes: { repeat: pulled(1), count: 1001 }, cursor: 1, more: true },
		"Over 1000 changes: too-many-changes at changes.",
	],
	[
		"pull response: seq out of order",
		{ changes: [pulled(2), pulled(1)], cursor: 2, more: false },
		"Seq 1 after seq 2: out-of-order at changes.",
	],
	[
		"pull response: cursor before the last seq",
		{ changes: [pulled(3)], cursor: 2, more: false },
		"Cursor 2 under seq 3: bad-integer at cursor.",
	],
	[
		"pull response: a ciphertext of 40 bytes",
		{
			changes: [pulled(1, { ciphertext: toBase64url(fixed("ciphertext", 40)) })],
			cursor: 1,
			more: false,
		},
		"Under 41 bytes: ciphertext-too-short at ciphertext.",
	],
]

/** Pull request and pull response cases: the page limit at its edges and each field of a change on a page. */
export async function miscWireCases(): Promise<VectorCase[]> {
	const rows: Array<[string, string, Inputs, string]> = [
		...pullCases.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"wire-pull",
			inputs,
			note,
		]),
		...responseCases.map(([name, inputs, note]): [string, string, Inputs, string] => [
			name,
			"wire-pull-response",
			inputs,
			note,
		]),
	]
	return casesOf(rows)
}
