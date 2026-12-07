import { fromHex, toBase64url } from "@trajectonomics/sync-core"
import type { HistoryChange, StoredChange, StoredEnvelope } from "./ports"

/** The most entries, changes or history rows one read answers (relay ADR 0001, decision 8). */
export const PAGE_SIZE = 1000

/** A change as a pull answers it: binary fields in base64url, the cause only when it was set. */
export function changeOut(change: StoredChange): Record<string, unknown> {
	return {
		seq: change.seq,
		blind_id: change.blind_id,
		epoch: change.epoch,
		author: change.author,
		log_head: toBase64url(fromHex(change.log_head)),
		ciphertext: toBase64url(change.ciphertext),
		signature: toBase64url(change.signature),
		...(change.cause === undefined ? {} : { cause: change.cause }),
	}
}

export function historyOut(change: HistoryChange): Record<string, unknown> {
	return { ...changeOut(change), received_at: change.received_at, replaced_at: change.replaced_at }
}

export function envelopeOut(envelope: StoredEnvelope): Record<string, unknown> {
	return {
		n: envelope.n,
		recipient: envelope.recipient,
		epoch: envelope.epoch,
		sealed: toBase64url(envelope.sealed),
	}
}
