import { concat, lengthPrefixed, u32be } from "./bytes"
import { SyncError } from "./errors"
import { compareUtf8 } from "./order"
import { sha256 } from "./suite"

/** The exact length of a sealed envelope: suite ‖ HPKE enc ‖ sealed space and index keys ‖ tag (ADR 0003, decision 3). */
export const SEALED_BYTES = 113

/** One sealed key envelope for a recipient in an epoch (ADR 0003, decision 3). */
export type Envelope = {
	readonly recipient: string
	readonly epoch: number
	readonly sealed: Uint8Array
}

/** True when every envelope is `SEALED_BYTES` long and no (recipient, epoch) appears twice (ADR 0004, decision 2). */
export function envelopesValid(envelopes: readonly Envelope[]): boolean {
	const seen = new Set<string>()
	for (const envelope of envelopes) {
		if (envelope.sealed.length !== SEALED_BYTES) return false
		const key = JSON.stringify([envelope.recipient, envelope.epoch])
		if (seen.has(key)) return false
		seen.add(key)
	}
	return true
}

/**
 * SHA-256 of the envelopes sorted by recipient in UTF-8 order, then by epoch. Each contributes
 * u16-prefixed recipient ‖ u32 epoch ‖ sealed bytes (ADR 0004, decision 2). Envelopes that break
 * `envelopesValid` throw, since two envelopes could then hash like one.
 */
export function envelopesHash(envelopes: readonly Envelope[]): Uint8Array {
	if (!envelopesValid(envelopes)) {
		throw new SyncError(
			"invalid-input",
			"envelopes must be 113-byte sealed values, each (recipient, epoch) once",
		)
	}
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
