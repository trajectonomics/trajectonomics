import type { StoredChange } from "../core/ports"
import type { SpaceData } from "./state"

/** Replaces each changed record's current row, moving the old one to history, and adds the new bytes. */
export function writeData(data: SpaceData, changes: readonly StoredChange[], now: number): void {
	let added = 0
	for (const change of changes) {
		const old = data.current.get(change.blind_id)
		if (old !== undefined) {
			data.history.push({ ...old, history_id: data.historyId, replaced_at: now })
			data.historyId += 1
		}
		data.current.set(change.blind_id, change)
		added += change.ciphertext.length
	}
	const last = changes.at(-1)
	if (data.meta !== undefined) {
		data.meta = {
			...data.meta,
			seq: last?.seq ?? data.meta.seq,
			bytes: data.meta.bytes + added,
		}
	}
}

/** Drops history replaced before `historyBefore`, with its bytes, and rate buckets before `rateBeforeMinute`. */
export function pruneData(
	data: SpaceData,
	input: { readonly historyBefore: number; readonly rateBeforeMinute: number },
): void {
	const kept = data.history.filter((h) => h.replaced_at >= input.historyBefore)
	const freed = data.history.length - kept.length
	const bytes = data.history
		.filter((h) => h.replaced_at < input.historyBefore)
		.reduce((sum, h) => sum + h.ciphertext.length, 0)
	data.history = kept
	if (data.meta !== undefined && freed > 0)
		data.meta = { ...data.meta, bytes: data.meta.bytes - bytes }
	for (const buckets of data.rate.values()) {
		for (const minute of [...buckets.keys()]) {
			if (minute < input.rateBeforeMinute) buckets.delete(minute)
		}
	}
}
