import {
	blindId,
	encryptRecord,
	fromHex,
	type JsonObject,
	signChange,
	toBase64url,
	toHex,
} from "../../src/index"
import { flipLastByte } from "./helpers"
import { accountOf, seedOf } from "./log-builder"
import { deviceOf, keysOf, randomOf, SPACE_ID, TXN } from "./scenario-helpers"

export type WireChange = {
	readonly seq: number
	readonly blind_id: string
	readonly epoch: number
	readonly author: string
	readonly log_head: string
	readonly ciphertext: string
	readonly signature: string
	readonly cause?: number | "restore"
}

/** One change as a writer makes it. The overrides break one part of it on purpose. */
export type ChangeSpec = {
	readonly by: string
	readonly seq: number
	readonly head: string
	readonly id: string
	readonly fields: JsonObject
	readonly signer?: string
	readonly epoch?: number
	readonly spaceId?: string
	/** The change's cause (ADR 0002, decision 5). It is signed, and sent as the wire change's `cause` when set. */
	readonly cause?: number | "restore"
	/** Sign and send under this record's blind id, while the ciphertext keeps its own (AAD). */
	readonly signBlind?: { readonly type: string; readonly id: string }
	/** Replace the wire blind id after signing, so the signature no longer covers it. */
	readonly wireBlind?: { readonly type: string; readonly id: string }
	/** Flip the last ciphertext byte after signing. */
	readonly flipLast?: boolean
}

/** Encrypts, signs and frames one change. Each encryption takes a label named by its scenario and seq. */
export function sealChange(scenarioId: string, spec: ChangeSpec): WireChange {
	const epoch = spec.epoch ?? 1
	const keys = keysOf(epoch)
	const spaceId = fromHex(spec.spaceId ?? SPACE_ID)
	const author = accountOf(spec.by)
	const record = encryptRecord({
		spaceKey: keys.spaceKey,
		indexKey: keys.indexKey,
		spaceId,
		epoch,
		type: TXN,
		id: spec.id,
		fields: spec.fields,
		device: deviceOf(spec.by),
		random: randomOf(`${scenarioId} seq ${spec.seq}`),
	})
	const signed = spec.signBlind === undefined ? record.blindId : blindOf(epoch, spec.signBlind)
	const signature = signChange({
		ed25519Seed: seedOf(spec.signer ?? spec.by),
		spaceId,
		author,
		epoch,
		logHead: fromHex(spec.head),
		blindId: signed,
		ciphertext: record.ciphertext,
		cause: spec.cause,
	})
	const sent = spec.flipLast ? fromHex(flipLastByte(toHex(record.ciphertext))) : record.ciphertext
	const wire = spec.wireBlind === undefined ? signed : blindOf(epoch, spec.wireBlind)
	return {
		seq: spec.seq,
		blind_id: toBase64url(wire),
		epoch,
		author,
		log_head: toBase64url(fromHex(spec.head)),
		ciphertext: toBase64url(sent),
		signature: toBase64url(signature),
		...(spec.cause === undefined ? {} : { cause: spec.cause }),
	}
}

function blindOf(
	epoch: number,
	record: { readonly type: string; readonly id: string },
): Uint8Array {
	return blindId(keysOf(epoch).indexKey, record.type, record.id)
}
