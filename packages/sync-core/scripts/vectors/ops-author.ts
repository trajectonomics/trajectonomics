import {
	authorEntry,
	type EpochKeys,
	fromHex,
	type JsonObject,
	type Kind,
	type LogEntry,
	replayLog,
	toHex,
} from "../../src/index"
import { asJson, bytesOf, type Handler, type Inputs, str, streamOf } from "./helpers"

/** The epochs a case gives its author the keys of, from `{epoch, spaceKey, indexKey}` rows. */
function epochKeysOf(inputs: Inputs): Map<number, EpochKeys> {
	const rows = inputs["epochKeys"] as ReadonlyArray<{
		readonly epoch: number
		readonly spaceKey: string
		readonly indexKey: string
	}>
	return new Map(
		rows.map((row) => [
			row.epoch,
			{ spaceKey: fromHex(row.spaceKey), indexKey: fromHex(row.indexKey) },
		]),
	)
}

/**
 * Writes one membership entry on top of a named log (ADR 0010, decision 5). The log replays first; the
 * entry is then authored from the case's author, kind, body, epoch keys and random stream. A refusal
 * gives its code, and a written entry gives its JSON, its envelopes as `{recipient, epoch, sealed}`,
 * and the new epoch's keys when the entry starts one.
 */
export const AUTHOR_OPS: Record<string, Handler> = {
	"log-author": async (inputs) => {
		const entries = inputs["entries"] as LogEntry[]
		const replay = replayLog(entries, { spaceId: entries[0]?.space_id ?? "" })
		if (!replay.ok)
			throw new Error(`the log of a log-author case does not replay: ${replay.problem}`)
		const stream = streamOf(str(inputs, "random"))
		const authored = await authorEntry({
			state: replay.state,
			author: { accountId: str(inputs, "author"), signingSeed: bytesOf(inputs, "signingSeed") },
			kind: str(inputs, "kind") as Kind,
			body: inputs["body"] as JsonObject,
			epochKeys: epochKeysOf(inputs),
			random: stream.random,
		})
		stream.assertUsed()
		if (!authored.ok) return { ok: false, problem: authored.problem }
		const newEpoch = authored.newEpoch
		return {
			ok: true,
			entry: asJson(authored.entry),
			envelopes: authored.envelopes.map((envelope) => ({
				recipient: envelope.recipient,
				epoch: envelope.epoch,
				sealed: toHex(envelope.sealed),
			})),
			...(newEpoch === undefined
				? {}
				: {
						newEpoch: {
							epoch: newEpoch.epoch,
							spaceKey: toHex(newEpoch.keys.spaceKey),
							indexKey: toHex(newEpoch.keys.indexKey),
						},
					}),
		}
	},
}
