import {
	type Envelope,
	fromBase64url,
	type LogEntry,
	validateLogAppend,
} from "@trajectonomics/sync-core"
import { call, decoderOf, spacePath } from "./call"
import { envelopesToWire } from "./encode"
import {
	type AppendedReply,
	appendedReplySchema,
	type CreatedReply,
	createdReplySchema,
	logPageSchema,
} from "./replies"
import { type Decoded, refusedBeforeSend } from "./reply"
import type { RelayReply, Transport } from "./transport"

/** One envelope on a log page, with its sealed bytes decoded. */
export type LogEnvelope = {
	readonly n: number
	readonly recipient: string
	readonly epoch: number
	readonly sealed: Uint8Array
}

/** A page of the membership log: the entries after the cursor, the caller's envelopes among them, and whether more follow. */
export type LogPage = {
	readonly entries: readonly LogEntry[]
	readonly envelopes: readonly LogEnvelope[]
	readonly more: boolean
	/** The notice of a deleted space, while the relay still keeps its log. */
	readonly notice?: unknown
}

/** `POST /v1/spaces`: a genesis entry and its envelopes. The validator runs before anything is sent. */
export async function createSpace(
	transport: Transport,
	entry: LogEntry,
	envelopes: readonly Envelope[],
): Promise<RelayReply<CreatedReply>> {
	const body = { entry, envelopes: envelopesToWire(envelopes) }
	const checked = validateLogAppend(body)
	if (!checked.ok) return refusedBeforeSend(checked)
	return call(transport, "POST", "/v1/spaces", body, decoderOf(createdReplySchema))
}

/** `POST /v1/spaces/{id}/log`: one membership entry and its envelopes. */
export async function appendLog(
	transport: Transport,
	spaceId: string,
	entry: LogEntry,
	envelopes: readonly Envelope[],
): Promise<RelayReply<AppendedReply>> {
	const body = { entry, envelopes: envelopesToWire(envelopes) }
	const checked = validateLogAppend(body)
	if (!checked.ok) return refusedBeforeSend(checked)
	return call(transport, "POST", `${spacePath(spaceId)}/log`, body, decoderOf(appendedReplySchema))
}

/** `GET /v1/spaces/{id}/log?after=`: one page of entries after `after`, every page from the start when it is absent. */
export async function readLog(
	transport: Transport,
	spaceId: string,
	after: number | undefined,
): Promise<RelayReply<LogPage>> {
	if (after !== undefined && (!Number.isSafeInteger(after) || after < 0)) {
		return refusedBeforeSend({ ok: false, code: "bad-integer", field: "after" })
	}
	const query = after === undefined ? "" : `?after=${after}`
	return call(transport, "GET", `${spacePath(spaceId)}/log${query}`, undefined, decodeLogPage)
}

/** Decodes a log page, whose sealed envelopes are base64url text on the wire. */
function decodeLogPage(json: unknown): Decoded<LogPage> {
	const parsed = logPageSchema.safeParse(json)
	if (!parsed.success) return { problem: { code: "bad-shape" } }
	const envelopes: LogEnvelope[] = []
	for (const envelope of parsed.data.envelopes) {
		const sealed = fromBase64url(envelope.sealed)
		if (sealed === undefined) return { problem: { code: "bad-encoding" } }
		envelopes.push({ n: envelope.n, recipient: envelope.recipient, epoch: envelope.epoch, sealed })
	}
	const { entries, more, notice } = parsed.data
	return { value: { entries, envelopes, more, ...(notice === undefined ? {} : { notice }) } }
}
