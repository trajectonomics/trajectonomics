import {
	encryptRecord,
	entryHash,
	type Identity,
	type JsonObject,
	type LogEntry,
	type Random,
	signChange,
	toBase64url,
} from "@trajectonomics/sync-core"
import type { Space } from "./test-sync"

/** The text every test record carries: it must never reach the disk in plain text. */
export const MARKER = "PLAINTEXT-MARKER-954"

/** A pulled change as the wire sends it: binary fields in base64url. */
export type WireChange = {
	readonly seq: number
	readonly blind_id: string
	readonly epoch: number
	readonly author: string
	readonly log_head: string
	readonly ciphertext: string
	readonly signature: string
}

export type LogReply = {
	readonly entries: LogEntry[]
	readonly envelopes: {
		readonly n: number
		readonly recipient: string
		readonly epoch: number
		readonly sealed: string
	}[]
	readonly more: boolean
}

/** A record's type, id and fields, as a device writes it. */
export type Plain = { readonly type: string; readonly id: string; readonly fields: JsonObject }

/** One record, encrypted under the epoch's keys (epoch 1 by default) and signed by the author, as a push carries it. */
export function changeFor(
	space: Space,
	signer: { readonly identity: Identity; readonly account: string },
	record: Plain,
	baseSeq: number,
	random: Random,
	epoch = 1,
): {
	readonly wire: Record<string, unknown>
	readonly ciphertext: Uint8Array
	readonly blindId: Uint8Array
} {
	const sealed = encryptRecord({
		spaceKey: space.spaceKey,
		indexKey: space.indexKey,
		spaceId: space.bytes,
		epoch,
		type: record.type,
		id: record.id,
		fields: record.fields,
		device: "device",
		random,
	})
	const logHead = entryHash(space.genesis)
	const signature = signChange({
		ed25519Seed: signer.identity.ed25519Seed,
		spaceId: space.bytes,
		author: signer.account,
		epoch,
		logHead,
		blindId: sealed.blindId,
		ciphertext: sealed.ciphertext,
		cause: undefined,
	})
	const wire = {
		blind_id: toBase64url(sealed.blindId),
		base_seq: baseSeq,
		epoch,
		log_head: toBase64url(logHead),
		ciphertext: toBase64url(sealed.ciphertext),
		signature: toBase64url(signature),
	}
	return { wire, ciphertext: sealed.ciphertext, blindId: sealed.blindId }
}
