import { compareUtf8, encryptRecord, toHex, WIRE_LIMITS } from "@trajectonomics/sync-core"
import { keyOf } from "./keys"
import type { Output, WireChange } from "./output"
import {
	batchItemOf,
	type Encrypt,
	type SealCtx,
	type Sealed,
	sealOne,
	selfChecks,
	wireOf,
} from "./seal"
import type { Working } from "./state"
import type { Deps, RecordKey } from "./types"

type Review = RecordKey & { readonly problem: "too-large" }
type Sealing = { readonly items: Sealed[]; readonly review: Review[] }

/**
 * Builds the push of every dirty record, in type and id order. Each is encrypted under the current
 * epoch, decrypted once to check it, and signed. A record with a held change waits, and so does one
 * whose blind id has a waiting change (ADR-0095 §8). A ciphertext over the wire limit is reviewed rather
 * than pushed, and the batch stops at the relay's count or size limit. A failed self-check sends
 * nothing. The batch is kept until the relay answers.
 */
export function prepare(d: Working, ctx: Deps, encrypt: Encrypt = encryptRecord): Partial<Output> {
	const signer = d.signer
	const deviceId = d.deviceId
	if (signer === undefined || deviceId === undefined) return { problem: "not-set-up" }
	const keys = d.keys.get(d.logState.epoch)
	if (keys === undefined) return { problem: "no-epoch-key" }
	const sealing = sealDirty(d, ctx, { encrypt, keys, deviceId })
	if (!sealing.items.every((item) => selfChecks(d, keys, item))) {
		return { problem: "self-check-failed" }
	}
	if (sealing.items.length === 0) {
		d.batch = undefined
		return { review: sealing.review }
	}
	d.batch = sealing.items.map(batchItemOf)
	const changes: WireChange[] = sealing.items.map((item) => wireOf(d, signer, item))
	return {
		push: { changes, keys: sealing.items.map((item) => item.key) },
		review: sealing.review,
	}
}

/** The dirty records to send, in order, up to the wire limits. A too-large one goes to review. */
function sealDirty(d: Working, ctx: Deps, sc: SealCtx): Sealing {
	const items: Sealed[] = []
	const review: Review[] = []
	const waiting = new Set(d.waiting.map((item) => item.blind))
	let bytes = 0
	for (const key of dirtyOrder(d)) {
		const record = d.records.get(keyOf(key.type, key.id))
		if (record === undefined) continue
		const sealed = sealOne(d, ctx, sc, key, record)
		if (waiting.has(toHex(sealed.blind))) continue
		const size = sealed.ciphertext.length
		if (size > WIRE_LIMITS.ciphertextBytes) {
			review.push({ ...key, problem: "too-large" })
			continue
		}
		if (items.length >= WIRE_LIMITS.pushChanges || bytes + size > WIRE_LIMITS.pushBytes) break
		items.push(sealed)
		bytes += size
	}
	return { items, review }
}

/** The dirty record keys, sorted by type then id, leaving out any record with a held change. */
function dirtyOrder(d: Working): RecordKey[] {
	const held = new Set(d.held.map((item) => keyOf(item.record.type, item.record.id)))
	return [...d.dirty]
		.filter(([key]) => !held.has(key))
		.map(([, key]) => key)
		.sort((a, b) => compareUtf8(a.type, b.type) || compareUtf8(a.id, b.id))
}
