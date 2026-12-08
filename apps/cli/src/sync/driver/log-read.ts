import type { LogEntry } from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import type { RelayClient } from "../relay/client"
import { relayError } from "../relay/failure"
import type { LogEnvelope } from "../relay/log-calls"
import { refusedByRelay } from "./fail"

/** A membership log read from its first entry: every entry, the envelopes on its pages, and the relay's generation. */
export type WholeLog = {
	readonly entries: LogEntry[]
	readonly envelopes: LogEnvelope[]
	readonly generation: string | null
	readonly notice?: unknown
}

/** Every page of a space's membership log, from entry 0 (ADR-0095 §2, join). A page that does not move on is refused. */
export async function readWholeLog(
	relay: RelayClient,
	spaceId: string,
): Promise<WholeLog | AppError> {
	const entries: LogEntry[] = []
	const envelopes: LogEnvelope[] = []
	let after: number | undefined
	let generation: string | null = null
	let notice: unknown
	for (;;) {
		const reply = await relay.readLog(spaceId, after)
		if (!reply.ok) return relayError(reply)
		entries.push(...reply.body.entries)
		envelopes.push(...reply.body.envelopes)
		generation = reply.generation
		if (reply.body.notice !== undefined) notice = reply.body.notice
		if (!reply.body.more) break
		const last = reply.body.entries.at(-1)
		if (last === undefined) return refusedByRelay("The sync relay sent a log page with no entries.")
		after = last.n
	}
	return { entries, envelopes, generation, ...(notice === undefined ? {} : { notice }) }
}
