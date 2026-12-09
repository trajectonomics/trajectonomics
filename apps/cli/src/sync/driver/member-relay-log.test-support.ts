import { entryHash, type LogEntry, toHex } from "@trajectonomics/sync-core"
import type { RelayClient } from "../relay/client"
import type { LogEnvelope } from "../relay/log-calls"
import { GENERATION } from "./session-testing"
import { reply } from "./share-fixtures.test-support"

/** The log routes of a fixture relay: created spaces, appended entries and their envelopes, read back. */
export function logParts(
	logs: Map<string, LogEntry[]>,
	envelopes: Map<string, LogEnvelope[]>,
): Partial<RelayClient> {
	return {
		createSpace: async (entry, spaceEnvelopes) => {
			logs.set(entry.space_id, [entry])
			envelopes.set(
				entry.space_id,
				spaceEnvelopes.map((envelope) => ({ n: 0, ...envelope })),
			)
			return reply({ generation: GENERATION })
		},
		appendLog: async (id, entry, entryEnvelopes) => {
			logs.set(id, [...(logs.get(id) ?? []), entry])
			envelopes.set(id, [
				...(envelopes.get(id) ?? []),
				...entryEnvelopes.map((envelope) => ({ n: entry.n, ...envelope })),
			])
			return reply({ n: entry.n, head: toHex(entryHash(entry)) })
		},
		readLog: async (id, after) =>
			reply({
				entries: (logs.get(id) ?? []).filter((entry) => after === undefined || entry.n > after),
				envelopes: (envelopes.get(id) ?? []).filter(
					(envelope) => after === undefined || envelope.n > after,
				),
				more: false,
			}),
	}
}
