import { readJson, SyncError, type WireFailure } from "@trajectonomics/sync-core"
import { isGeneration } from "../engine/generation"
import type { RelayRefused, RelayReply, Sent } from "./transport"

/** A decoder's result: the decoded value, or the problem a body has. */
export type Decoded<T> = { readonly value: T } | { readonly problem: unknown }

/** A refusal with the status, the relay's `error` word and the body it sent. */
export function refused(status: number, error: string | null, detail: unknown): RelayRefused {
	return { ok: false, code: "sync_relay_refused", status, error, detail }
}

/**
 * The client's reply to an answered request: the decoded body on a 2xx, a refusal otherwise. A 2xx whose
 * body is not JSON, or does not decode, is a refusal with `error` `bad-response`. A 2xx whose present
 * `Sync-Generation` header is malformed is refused as a whole with `bad-generation`, before its body is
 * read. A non-2xx answer is read by its status alone: its header is ignored.
 */
export function replyOf<T>(sent: Sent, decode: (json: unknown) => Decoded<T>): RelayReply<T> {
	const json = parsedOf(sent.text)
	if (sent.status < 200 || sent.status > 299) {
		return refused(sent.status, errorOf(json), json ?? null)
	}
	if (sent.generation !== null && !isGeneration(sent.generation)) {
		return refused(sent.status, "bad-generation", null)
	}
	if (json === undefined) return refused(sent.status, "bad-response", null)
	const decoded = decode(json)
	if ("problem" in decoded) return refused(sent.status, "bad-response", decoded.problem)
	return { ok: true, status: sent.status, body: decoded.value, generation: sent.generation }
}

/**
 * A request this client refuses before it is sent, as the relay answers the same body: `400 bad-request`,
 * with sync-core's `code` and `field` (relay ADR 0001, decision 5). Nothing reaches the relay.
 */
export function refusedBeforeSend(failure: WireFailure): RelayRefused {
	return refused(400, "bad-request", { code: failure.code, field: failure.field })
}

/** The decoded value of a body sync-core's validator checked, or the validator's failure. */
export function decodedOf<T>(
	result: { readonly ok: true; readonly value: T } | WireFailure,
): Decoded<T> {
	return result.ok
		? { value: result.value }
		: { problem: { code: result.code, field: result.field } }
}

// A body the reading rule refuses (ADR 0011) is not JSON to this client.
function parsedOf(text: string): unknown {
	try {
		return readJson(text)
	} catch (error) {
		if (error instanceof SyncError) return undefined
		throw error
	}
}

function errorOf(json: unknown): string | null {
	if (typeof json !== "object" || json === null) return null
	if ("error" in json && typeof json.error === "string") return json.error
	return "stale" in json && Array.isArray(json.stale) ? "stale" : null
}
