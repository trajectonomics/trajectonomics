import { fieldsText, keyOf } from "./keys"
import type { Working } from "./state"
import type { Verdict } from "./types"

/**
 * The relay took the batch. Each change's seq becomes its blind id's base for the next push, and a
 * record whose fields did not change since it was sent is clean. A record edited meanwhile stays dirty.
 * A quarantined or waiting change for a blind id just pushed is superseded at the relay, so it is dropped.
 */
export function pushAccepted(d: Working, seqs: readonly number[]): Verdict[] {
	const batch = d.batch
	d.batch = undefined
	const valid = seqs.every((seq) => Number.isSafeInteger(seq) && seq >= 0)
	if (batch === undefined || batch.length !== seqs.length || !valid) {
		return [{ verdict: "refused", problem: "bad-push-response" }]
	}
	batch.forEach((item, index) => {
		d.relaySeqs.set(item.blind, seqs[index] ?? 0)
		const key = keyOf(item.key.type, item.key.id)
		const local = d.records.get(key)
		if (local !== undefined && fieldsText(local) === item.pushed) d.dirty.delete(key)
	})
	const pushed = new Set(batch.map((item) => item.blind))
	d.quarantined = d.quarantined.filter((item) => !pushed.has(item.blind))
	d.waiting = d.waiting.filter((item) => !pushed.has(item.blind))
	d.cleanSincePush = false
	return []
}

/** The relay refused the batch as stale: it is dropped, its records stay dirty, and the device pulls before it pushes again. */
export function pushStale(d: Working): Verdict[] {
	d.batch = undefined
	return [{ verdict: "warned", problem: "stale" }]
}
