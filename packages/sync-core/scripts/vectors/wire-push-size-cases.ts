import type { Inputs, VectorCase } from "./helpers"
import { change, FILL_64K, many, pushVectors } from "./wire-push-helpers"

const fills = (count: number): Record<string, unknown>[] => many(count, { ciphertext: FILL_64K })

/** Push cases at the size limits: the count, one ciphertext, and the total of 4 MiB. */
export async function pushSizeCases(): Promise<VectorCase[]> {
	const named: Array<[string, Inputs, string]> = [
		[
			"push: 500 changes, the count limit",
			{ changes: many(500) },
			"Exactly 500 changes is the most a push may hold. Valid.",
		],
		[
			"push: 501 changes",
			{ changes: many(501) },
			"One change over the 500 limit: too-many-changes at changes.",
		],
		[
			"push: a 64 KiB ciphertext",
			{ changes: [change({ ciphertext: FILL_64K })] },
			"A ciphertext of exactly 65536 bytes is at the limit. Its base64url is 87382 characters, and that is the longest a valid ciphertext can be. Valid.",
		],
		[
			"push: a 64 KiB + 1 ciphertext",
			{ changes: [change({ ciphertext: { fill: 65537 } })] },
			"65537 bytes is one over the limit; its base64url is longer than 87382 characters, so it is ciphertext-too-large at ciphertext.",
		],
		[
			"push: exactly 4 MiB",
			{ changes: fills(64) },
			"64 changes of 65536 bytes sum to 4194304 bytes, which is exactly 4 MiB. A push's size is the sum of its decoded ciphertexts. Valid.",
		],
		[
			"push: 4 MiB + 1 byte",
			{ changes: [...fills(64), change()] },
			"The 64 full changes make 4 MiB, and the 65th adds one more byte: push-too-large at changes.",
		],
	]
	return pushVectors(named)
}
