import type { Inputs, VectorCase } from "./helpers"
import { change, FILL_64K, many, pushVectors } from "./wire-push-helpers"

const fills = (count: number): Record<string, unknown> => many(count, { ciphertext: FILL_64K })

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
			"The 65536-byte limit, 87382 characters. Valid.",
		],
		[
			"push: a 64 KiB + 1 ciphertext",
			{ changes: [change({ ciphertext: { repeat: "A", count: 87383 } })] },
			"One byte over: ciphertext-too-large at ciphertext.",
		],
		["push: exactly 4 MiB", { changes: fills(64) }, "64 full changes make exactly 4 MiB. Valid."],
		[
			"push: 4 MiB + one change",
			{ changes: [fills(64), change()] },
			"4 MiB plus 41 bytes: push-too-large at changes.",
		],
	]
	return pushVectors(named)
}
