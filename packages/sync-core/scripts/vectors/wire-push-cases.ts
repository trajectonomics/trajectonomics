import { toBase64url } from "../../src/index"
import type { Inputs, VectorCase } from "./helpers"
import { fixed } from "./helpers"
import { BLIND, change, nonCanonical, pushVectors } from "./wire-push-helpers"
import { pushLogCases } from "./wire-push-log-cases"

/** Push cases for each field: its type, its length, its epoch and the causes it may name. */
export async function pushCases(): Promise<VectorCase[]> {
	const named: Array<[string, Inputs, string]> = [
		[
			"push: one minimal change",
			{ changes: [change()] },
			"Every field, a 41-byte ciphertext. Valid.",
		],
		[
			"push: a ciphertext of 40 bytes",
			{ changes: [change({ ciphertext: toBase64url(fixed("ciphertext", 40)) })] },
			"Under the 41-byte minimum: ciphertext-too-short at ciphertext.",
		],
		[
			"push: a blind id of 15 bytes",
			{ changes: [change({ blind_id: toBase64url(fixed("blind id", 15)) })] },
			"A blind id is exactly 16 bytes: bad-length at blind_id.",
		],
		[
			"push: a blind id of 20 MB",
			{ changes: [change({ blind_id: { repeat: "A", count: 20971520 } })] },
			"Length is checked before decoding: bad-length at blind_id.",
		],
		[
			"push: base_seq of -1",
			{ changes: [change({ base_seq: -1 })] },
			"A base_seq is a non-negative safe integer, so -1 is bad-integer at base_seq.",
		],
		[
			"push: base_seq past the safe range",
			{ changes: [change({ base_seq: 9007199254740992 })] },
			"2^53 is not a safe integer, so it is bad-integer at base_seq.",
		],
		[
			"push: an epoch of 2^32",
			{ changes: [change({ epoch: 4294967296 })] },
			"An epoch is a u32, so 2^32 is bad-integer at epoch.",
		],
		[
			"push: an epoch of 2^32 - 1",
			{ changes: [change({ epoch: 4294967295 })] },
			"The largest epoch a u32 holds is 4294967295. Valid.",
		],
		[
			"push: a signature of 63 bytes",
			{ changes: [change({ signature: toBase64url(fixed("signature", 63)) })] },
			"An Ed25519 signature is 64 bytes: bad-length at signature.",
		],
		[
			"push: a non-canonical blind id",
			{ changes: [change({ blind_id: nonCanonical(BLIND) })] },
			"A padding bit is set: bad-encoding at blind_id.",
		],
		[
			"push: a restore cause",
			{ changes: [change({ cause: "restore" })] },
			"A cause may be restore. Valid.",
		],
		[
			"push: a numeric cause",
			{ changes: [change({ cause: 5 })] },
			"A cause may be a log entry number. Valid.",
		],
		[
			"push: a text cause",
			{ changes: [change({ cause: "later" })] },
			'A cause is a number or restore, so "later" is bad-cause at cause.',
		],
		[
			"push: an unknown field",
			{ changes: [change({ mystery: 1 })] },
			"An unknown field: unknown-field at change.",
		],
		[
			"push: changes that is not a list",
			{ changes: "none" },
			"changes must be an array: bad-field at changes.",
		],
	]
	return pushVectors([...named, ...pushLogCases])
}
