import type { Envelope } from "@trajectonomics/sync-core"
import { formatClock, type PulledChange, toBase64url } from "@trajectonomics/sync-core"

/** One field value with its clock, as a device writes it. */
export function field(value: unknown, ms: number, device = "0123456789abcdef"): [unknown, string] {
	return [value, formatClock({ ms, counter: 0, device })]
}

/** An envelope as the relay wire carries it. */
export function envelopeToWire(envelope: Envelope): unknown {
	return {
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(envelope.sealed),
	}
}

/** A change as the push wire carries it, against the last seq the device saw for it (0 when new). */
export function changeToWire(change: Omit<PulledChange, "seq">, baseSeq = 0): unknown {
	return {
		blind_id: toBase64url(change.blind_id),
		base_seq: baseSeq,
		epoch: change.epoch,
		log_head: toBase64url(change.log_head),
		ciphertext: toBase64url(change.ciphertext),
		signature: toBase64url(change.signature),
	}
}
