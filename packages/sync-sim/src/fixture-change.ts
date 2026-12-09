import {
	encryptRecord,
	type FieldValue,
	fromHex,
	type JsonObject,
	type PulledChange,
	toHex,
} from "@trajectonomics/sync-core"
import { signingKeysOf } from "./account-keys"
import { signMemo } from "./memo"
import { storeOf } from "./relay"
import type { Sim } from "./sim-types"
import { b64 } from "./wire"

/**
 * A change an account signs at a space's current head, with its record encrypted at epoch 1. The
 * pieces are returned both as the parsed change (for the device) and as the wire body (for the relay).
 */
export function signedChange(
	sim: Sim,
	space: number,
	account: number,
	record: {
		readonly type: string
		readonly id: string
		readonly fields: Record<string, FieldValue>
	},
	options: {
		readonly baseSeq?: number
		readonly cause?: number | "restore"
		readonly ciphertext?: Uint8Array
	} = {},
): {
	readonly parsed: PulledChange
	readonly wire: Record<string, unknown>
	readonly blind: string
} {
	const ring = sim.world.keyring
	const head = storeOf(sim.relay, space).meta()?.state.head
	const author = sim.world.accounts[account]
	if (head === undefined || author === undefined) throw new Error("no such space or account")
	const logHead = fromHex(head)
	const sealed = encryptRecord({
		spaceKey: ring.spaceKey(space, 1),
		indexKey: ring.indexKey(space),
		spaceId: ring.spaceId(space),
		epoch: 1,
		type: record.type,
		id: record.id,
		fields: record.fields as unknown as JsonObject,
		device: "0123456789abcdef",
		random: sim.nonce,
	})
	const ciphertext = options.ciphertext ?? sealed.ciphertext
	const cause = options.cause
	const headState = storeOf(sim.relay, space).meta()?.state
	const signing = headState === undefined ? undefined : signingKeysOf(sim, author, headState)
	if (signing === undefined) throw new Error("no such space or account")
	const signature = signMemo(sim.memo, signing.ed25519, signing.ed25519Public, {
		spaceId: ring.spaceId(space),
		author: author.id,
		epoch: 1,
		logHead,
		blindId: sealed.blindId,
		ciphertext,
		cause,
	})
	const parsed: PulledChange = {
		seq: 0,
		blind_id: sealed.blindId,
		epoch: 1,
		author: author.id,
		log_head: logHead,
		ciphertext,
		signature,
		...(cause === undefined ? {} : { cause }),
	}
	const wire = {
		blind_id: b64(sealed.blindId),
		base_seq: options.baseSeq ?? 0,
		epoch: 1,
		log_head: b64(logHead),
		ciphertext: b64(ciphertext),
		signature: b64(signature),
		...(cause === undefined ? {} : { cause }),
	}
	return { parsed, wire, blind: toHex(sealed.blindId) }
}
