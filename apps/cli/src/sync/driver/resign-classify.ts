import {
	decryptRecord,
	fromHex,
	type PulledChange,
	type RecordPlaintext,
	verifyChange,
} from "@trajectonomics/sync-core"
import { fieldsOf } from "../engine/fields"
import { headIndexOf } from "./resign-scan"

/** One epoch's keys as bytes, as the engine's state holds them. */
export type EpochKeysLike = { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }

/** A scanned change ready to re-sign: the change as the relay holds it, and its decrypted record. */
export type ReadyChange = { readonly change: PulledChange; readonly plain: RecordPlaintext }

/** How the scanned changes fell: ready to seal, skipped because this device holds them pending, or unreadable. */
export type Classified = {
	readonly ready: readonly ReadyChange[]
	readonly skipped: number
	readonly unreadable: number
}

/** What a classification runs against: the entry it would vouch under, the keys, and the pending `seq`s. */
export type ClassifyInput = {
	readonly spaceId: string
	readonly n: number
	readonly knownHeads: readonly string[]
	readonly pendingSeqs: ReadonlySet<number>
	readonly formerKeys: ReadonlyMap<string, Uint8Array>
	readonly keys: ReadonlyMap<number, EpochKeysLike>
	readonly changes: readonly PulledChange[]
}

type Verdict =
	| { readonly kind: "ready"; readonly plain: RecordPlaintext }
	| { readonly kind: "skipped" | "unreadable" }

/**
 * Checks every re-sign candidate the way this device checks any change (cli ADR-0095 §10): its log head must be
 * one this device knows and older than entry `n`, its signature must verify under its author's last key before
 * that entry, and it must decrypt under its epoch's keys to well-formed fields. A change whose `seq` sits in
 * `sync_pending` is skipped, never vouched for; any other failure is unreadable.
 */
export function classifyChanges(input: ClassifyInput): Classified {
	const ready: ReadyChange[] = []
	let skipped = 0
	let unreadable = 0
	for (const change of input.changes) {
		const verdict = verdictOf(input, change)
		if (verdict.kind === "ready") ready.push({ change, plain: verdict.plain })
		else if (verdict.kind === "skipped") skipped += 1
		else unreadable += 1
	}
	return { ready, skipped, unreadable }
}

function verdictOf(input: ClassifyInput, change: PulledChange): Verdict {
	const head = headIndexOf(input.knownHeads, change.log_head)
	if (head === undefined || head >= input.n) return { kind: "unreadable" }
	if (input.pendingSeqs.has(change.seq)) return { kind: "skipped" }
	if (!signedByFormer(input, change)) return { kind: "unreadable" }
	const keys = input.keys.get(change.epoch)
	if (keys === undefined) return { kind: "unreadable" }
	try {
		const plain = decryptRecord({
			spaceKey: keys.spaceKey,
			indexKey: keys.indexKey,
			spaceId: fromHex(input.spaceId),
			epoch: change.epoch,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
		})
		return fieldsOf(plain.fields) === undefined ? { kind: "unreadable" } : { kind: "ready", plain }
	} catch {
		return { kind: "unreadable" }
	}
}

function signedByFormer(input: ClassifyInput, change: PulledChange): boolean {
	const publicKey = input.formerKeys.get(change.author)
	if (publicKey === undefined) return false
	try {
		return verifyChange({
			publicKey,
			signature: change.signature,
			spaceId: fromHex(input.spaceId),
			author: change.author,
			epoch: change.epoch,
			logHead: change.log_head,
			blindId: change.blind_id,
			ciphertext: change.ciphertext,
			cause: change.cause,
		})
	} catch {
		return false
	}
}
