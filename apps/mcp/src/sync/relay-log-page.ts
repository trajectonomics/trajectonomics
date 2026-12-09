import { fromBase64url, type LogEntry, SEALED_BYTES } from "@trajectonomics/sync-core"

/** One envelope on a log page, with its sealed bytes decoded: the caller's envelopes, by entry number. */
export type LogEnvelope = {
	readonly n: number
	readonly recipient: string
	readonly epoch: number
	readonly sealed: Uint8Array
}

/** A page of the membership log: entries after the cursor, the caller's envelopes, more-follows, and the raw deletion notice when the relay carries one. */
export type LogPage = {
	readonly entries: readonly LogEntry[]
	readonly envelopes: readonly LogEnvelope[]
	readonly more: boolean
	/** The relay's deletion notice, unverified: `undefined` when the page carries none. Verification is the reader's job. */
	readonly notice: unknown
}

type PageFields = {
	readonly entries: readonly LogEntry[]
	readonly raw: unknown
	readonly more: boolean
	readonly notice: unknown
}

function pageFieldsOf(json: unknown): PageFields | undefined {
	if (typeof json !== "object" || json === null) return undefined
	const page = json as { entries?: unknown; envelopes?: unknown; more?: unknown; notice?: unknown }
	if (!Array.isArray(page.entries) || typeof page.more !== "boolean") return undefined
	return {
		entries: page.entries as LogEntry[],
		raw: page.envelopes,
		more: page.more,
		notice: page.notice,
	}
}

/** Decodes one log page reply: its entries, the caller's envelopes among them, and whether more follow. */
export function decodeLogPage(json: unknown): LogPage {
	const page = pageFieldsOf(json)
	if (page === undefined) throw new Error("log page refused: bad-shape")
	return {
		entries: page.entries,
		envelopes: envelopesOf(page.raw),
		more: page.more,
		notice: page.notice,
	}
}

function envelopesOf(raw: unknown): LogEnvelope[] {
	if (!Array.isArray(raw)) return []
	return raw.flatMap((item) => {
		const envelope = envelopeOf(item)
		return envelope === undefined ? [] : [envelope]
	})
}

type EnvelopeFields = {
	readonly n: number
	readonly recipient: string
	readonly epoch: number
	readonly sealedText: string
}

function envelopeOf(raw: unknown): LogEnvelope | undefined {
	const fields = fieldsOf(raw)
	if (fields === undefined) return undefined
	const sealed = fromBase64url(fields.sealedText)
	return sealed === undefined || sealed.length !== SEALED_BYTES
		? undefined
		: { n: fields.n, recipient: fields.recipient, epoch: fields.epoch, sealed }
}

function fieldsOf(raw: unknown): EnvelopeFields | undefined {
	if (typeof raw !== "object" || raw === null) return undefined
	const item = raw as { n?: unknown; recipient?: unknown; epoch?: unknown; sealed?: unknown }
	if (typeof item.n !== "number" || typeof item.recipient !== "string") return undefined
	if (typeof item.epoch !== "number" || typeof item.sealed !== "string") return undefined
	return { n: item.n, recipient: item.recipient, epoch: item.epoch, sealedText: item.sealed }
}
