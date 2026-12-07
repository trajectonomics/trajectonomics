import { toBase64url } from "../../src/index"
import type { Inputs, VectorCase } from "./helpers"
import { fixed } from "./helpers"
import { BLIND, change, nonCanonical, pushVectors } from "./wire-push-helpers"

/** Push cases for each field: its type, its length, and the causes it may name. */
export async function pushCases(): Promise<VectorCase[]> {
	const named: Array<[string, Inputs, string]> = [
		[
			"push: one minimal change",
			{ changes: [change()] },
			"A change with every required field and a one-byte ciphertext. Valid.",
		],
		[
			"push: a blind id of 15 bytes",
			{ changes: [change({ blind_id: toBase64url(fixed("blind id", 15)) })] },
			"A blind id is exactly 16 bytes: bad-length at blind_id.",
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
			"push: a signature of 63 bytes",
			{ changes: [change({ signature: toBase64url(fixed("signature", 63)) })] },
			"An Ed25519 signature is 64 bytes: bad-length at signature.",
		],
		[
			"push: a non-canonical blind id",
			{ changes: [change({ blind_id: nonCanonical(BLIND) })] },
			"The last character's padding bit is set, so the text is not the one canonical base64url of those bytes: bad-encoding at blind_id.",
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
			"A change holds only the fields of the wire form; mystery is unknown-field at change.",
		],
		[
			"push: changes that is not a list",
			{ changes: "none" },
			"changes must be an array: bad-field at changes.",
		],
	]
	return pushVectors(named)
}
