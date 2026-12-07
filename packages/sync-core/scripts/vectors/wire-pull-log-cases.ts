import { toBase64url } from "../../src/index"
import type { Inputs } from "./helpers"
import { fixed } from "./helpers"
import { pulled, without } from "./wire-push-helpers"

/** Pull response cases for a pulled change's log head (required) and its cause (a number, restore or text). */
export const pullLogCases: Array<[string, Inputs, string]> = [
	[
		"pull response: a change with no log head",
		{ changes: [without(pulled(1), "log_head")], cursor: 1, more: false },
		"log_head is required on a pulled change: missing-field at change.",
	],
	[
		"pull response: a log head of 31 bytes",
		{
			changes: [pulled(1, { log_head: toBase64url(fixed("log head", 31)) })],
			cursor: 1,
			more: false,
		},
		"A log head is exactly 32 bytes: bad-length at log_head.",
	],
	[
		"pull response: a numeric cause",
		{ changes: [pulled(1, { cause: 5 })], cursor: 1, more: false },
		"A pulled change may carry a log entry number as its cause. Valid.",
	],
	[
		"pull response: a restore cause",
		{ changes: [pulled(1, { cause: "restore" })], cursor: 1, more: false },
		"A pulled change may carry restore as its cause. Valid.",
	],
	[
		"pull response: a text cause",
		{ changes: [pulled(1, { cause: "nope" })], cursor: 1, more: false },
		'A cause is a number or restore, so "nope" is bad-cause at cause.',
	],
	[
		"pull response: a null cause",
		{ changes: [pulled(1, { cause: null })], cursor: 1, more: false },
		"A cause is absent, a u32 or restore. null is none of those: bad-cause at cause.",
	],
]
