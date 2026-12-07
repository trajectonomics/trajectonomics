import { concat, lengthPrefixed, u32be } from "./bytes"
import { compareUtf8 } from "./order"
import { sha256 } from "./suite"

/** One sealed key envelope for a recipient in an epoch (ADR 0003, decision 3). */
export type Envelope = {
	readonly recipient: string
	readonly epoch: number
	readonly sealed: Uint8Array
}

/**
 * SHA-256 of the envelopes sorted by recipient in UTF-8 order, then by epoch. Each contributes
 * u16-prefixed recipient ‖ u32 epoch ‖ sealed bytes (ADR 0004, decision 2).
 */
export function envelopesHash(envelopes: readonly Envelope[]): Uint8Array {
	const sorted = [...envelopes].sort(
		(a, b) => compareUtf8(a.recipient, b.recipient) || a.epoch - b.epoch,
	)
	return sha256(
		concat(
			...sorted.map((envelope) =>
				concat(lengthPrefixed(envelope.recipient), u32be(envelope.epoch), envelope.sealed),
			),
		),
	)
}
