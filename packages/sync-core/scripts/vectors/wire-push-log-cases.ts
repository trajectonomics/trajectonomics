import { toBase64url } from "../../src/index"
import type { Inputs } from "./helpers"
import { fixed } from "./helpers"
import { change, LOG_HEAD, nonCanonical, without } from "./wire-push-helpers"

/** Push cases for a change's log head (32 bytes, required) and its cause (a u32 or restore). */
export const pushLogCases: Array<[string, Inputs, string]> = [
	[
		"push: a null cause",
		{ changes: [change({ cause: null })] },
		"A cause is absent, a u32 or restore. null is none of those: bad-cause at cause.",
	],
	[
		"push: a cause of 2^32",
		{ changes: [change({ cause: 4294967296 })] },
		"A log entry number is a u32, so 2^32 is bad-cause at cause.",
	],
	[
		"push: a cause of 2^32 - 1",
		{ changes: [change({ cause: 4294967295 })] },
		"The largest log entry number a u32 holds is 4294967295. Valid.",
	],
	[
		"push: no log head",
		{ changes: [without(change(), "log_head")] },
		"log_head is required, so a change without it is missing-field at change.",
	],
	[
		"push: a log head of 31 bytes",
		{ changes: [change({ log_head: toBase64url(fixed("log head", 31)) })] },
		"A log head is exactly 32 bytes: bad-length at log_head.",
	],
	[
		"push: a non-canonical log head",
		{ changes: [change({ log_head: nonCanonical(LOG_HEAD) })] },
		"A padding bit is set: bad-encoding at log_head.",
	],
]
