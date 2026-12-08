import {
	type Envelope,
	fromBase64url,
	type PulledChange,
	type PullResponse,
	type PushChange,
	toBase64url,
} from "@trajectonomics/sync-core"
import type { WireChange } from "../engine"
import type { WireEnvelope } from "../wire-schemas"

/** The pull reply as the relay sent it: binary fields back to unpadded base64url, the rest as decoded. */
export function pullWire(reply: PullResponse): unknown {
	return { changes: reply.changes.map(changeWire), cursor: reply.cursor, more: reply.more }
}

function changeWire(change: PulledChange): Record<string, unknown> {
	return {
		seq: change.seq,
		blind_id: toBase64url(change.blind_id),
		epoch: change.epoch,
		author: change.author,
		log_head: toBase64url(change.log_head),
		ciphertext: toBase64url(change.ciphertext),
		signature: toBase64url(change.signature),
		...(change.cause === undefined ? {} : { cause: change.cause }),
	}
}

/** The push the engine built, decoded for `client.push`, which encodes it again. */
export function pushChangeOf(change: WireChange): PushChange {
	return {
		blind_id: bytesOf(change.blind_id),
		base_seq: change.base_seq,
		epoch: change.epoch,
		log_head: bytesOf(change.log_head),
		ciphertext: bytesOf(change.ciphertext),
		signature: bytesOf(change.signature),
	}
}

function bytesOf(text: string): Uint8Array {
	const bytes = fromBase64url(text)
	if (bytes === undefined) throw new Error("engine push holds a field that is not base64url")
	return bytes
}

/** An envelope in wire form: its sealed bytes as unpadded base64url. */
export function wireOf(envelope: Envelope): WireEnvelope {
	return {
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(envelope.sealed),
	}
}

/** A wire envelope as an envelope, or undefined when its sealed text is not base64url. */
export function envelopeOf(wire: WireEnvelope): Envelope | undefined {
	const sealed = fromBase64url(wire.sealed)
	return sealed === undefined ? undefined : { recipient: wire.recipient, epoch: wire.epoch, sealed }
}

/** Wire envelopes as envelopes, or undefined when any of them is not readable. */
export function envelopesOf(wires: readonly WireEnvelope[]): Envelope[] | undefined {
	const decoded = wires.map(envelopeOf)
	const envelopes = decoded.filter((item): item is Envelope => item !== undefined)
	return envelopes.length === decoded.length ? envelopes : undefined
}
