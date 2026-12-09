import {
	canonicalize,
	decryptRecord,
	encryptRecord,
	equalBytes,
	fromHex,
	type JsonValue,
	type PulledChange,
	type PushChange,
	type Random,
	signChange,
} from "@trajectonomics/sync-core"
import { type AppError, fail } from "../../errors"
import type { EpochKeysLike, ReadyChange } from "./resign-classify"

/** What sealing a re-sign needs: the space, the current epoch and head, its keys, and this device's signer. */
export type SealContext = {
	readonly spaceId: string
	readonly epoch: number
	readonly head: string
	readonly keys: EpochKeysLike
	readonly signerSeed: Uint8Array
	readonly author: string
	readonly random: Random
}

/** One ready change re-encrypted and signed: its scanned change, and the push it goes out as. */
export type SealedChange = { readonly source: PulledChange; readonly push: PushChange }

/** The sealed changes, and how many ready ones reproduced a different blind id. */
export type Sealed = { readonly sealed: readonly SealedChange[]; readonly unreadable: number }

/**
 * Re-encrypts each ready change as it is under the current epoch (cli ADR-0095 §10), signed at the current head
 * with `cause` the entry's number. A different blind id is unreadable; a failed self-check stops the re-sign.
 */
export function sealChanges(
	ctx: SealContext,
	ready: readonly ReadyChange[],
	n: number,
): Sealed | AppError {
	const sealed: SealedChange[] = []
	let unreadable = 0
	for (const item of ready) {
		const made = sealOne(ctx, item, n)
		if (made === undefined) unreadable += 1
		else if (!selfChecks(ctx, item, made.push)) return fail("sync_self_check_failed")
		else sealed.push(made)
	}
	return { sealed, unreadable }
}

function sealOne(ctx: SealContext, item: ReadyChange, n: number): SealedChange | undefined {
	const encrypted = encryptRecord({
		spaceKey: ctx.keys.spaceKey,
		indexKey: ctx.keys.indexKey,
		spaceId: fromHex(ctx.spaceId),
		epoch: ctx.epoch,
		type: item.plain.type,
		id: item.plain.id,
		fields: item.plain.fields,
		device: item.plain.device,
		random: ctx.random,
	})
	if (!equalBytes(encrypted.blindId, item.change.blind_id)) return undefined
	const logHead = fromHex(ctx.head)
	const signature = signChange({
		ed25519Seed: ctx.signerSeed,
		spaceId: fromHex(ctx.spaceId),
		author: ctx.author,
		epoch: ctx.epoch,
		logHead,
		blindId: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
		cause: n,
	})
	return {
		source: item.change,
		push: {
			blind_id: encrypted.blindId,
			base_seq: item.change.seq,
			epoch: ctx.epoch,
			log_head: logHead,
			ciphertext: encrypted.ciphertext,
			signature,
			cause: n,
		},
	}
}

function selfChecks(ctx: SealContext, item: ReadyChange, push: PushChange): boolean {
	try {
		const plain = decryptRecord({
			spaceKey: ctx.keys.spaceKey,
			indexKey: ctx.keys.indexKey,
			spaceId: fromHex(ctx.spaceId),
			epoch: ctx.epoch,
			blindId: push.blind_id,
			ciphertext: push.ciphertext,
		})
		return (
			canonicalize(plain as unknown as JsonValue) ===
			canonicalize(item.plain as unknown as JsonValue)
		)
	} catch {
		return false
	}
}
