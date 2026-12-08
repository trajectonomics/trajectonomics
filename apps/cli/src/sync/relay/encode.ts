import { type Envelope, type PushChange, toBase64url } from "@trajectonomics/sync-core"

/** The wire form of envelopes: each sealed value as unpadded base64url (relay ADR 0001, decision 8). */
export function envelopesToWire(envelopes: readonly Envelope[]): {
	recipient: string
	epoch: number
	sealed: string
}[] {
	return envelopes.map((envelope) => ({
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(envelope.sealed),
	}))
}

/** The wire form of one pushed change: its binary fields as unpadded base64url, its `base_seq` as given (ADR 0002, decision 5). */
export function changeToWire(change: PushChange): Record<string, unknown> {
	return {
		blind_id: toBase64url(change.blind_id),
		base_seq: change.base_seq,
		epoch: change.epoch,
		log_head: toBase64url(change.log_head),
		ciphertext: toBase64url(change.ciphertext),
		signature: toBase64url(change.signature),
		...(change.cause === undefined ? {} : { cause: change.cause }),
	}
}
