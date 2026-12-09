import { WIRE_LIMITS } from "@trajectonomics/sync-core"
import type { SealedChange } from "./resign-seal"

/** The wire limits a batch of re-signs splits at: a change count, and a ciphertext byte total. */
export type BatchLimits = { readonly pushChanges: number; readonly pushBytes: number }

/** Splits sealed changes into batches in the order sealed, at the relay's count and byte limits. */
export function batchesOf(
	items: readonly SealedChange[],
	limits: BatchLimits = WIRE_LIMITS,
): SealedChange[][] {
	const batches: SealedChange[][] = []
	let batch: SealedChange[] = []
	let bytes = 0
	for (const item of items) {
		const size = item.push.ciphertext.length
		if (
			batch.length > 0 &&
			(batch.length >= limits.pushChanges || bytes + size > limits.pushBytes)
		) {
			batches.push(batch)
			batch = []
			bytes = 0
		}
		batch.push(item)
		bytes += size
	}
	if (batch.length > 0) batches.push(batch)
	return batches
}
