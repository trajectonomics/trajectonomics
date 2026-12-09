import { fromHex, type LogEntry, openEnvelope, toHex } from "@trajectonomics/sync-core"
import type { ReaderDeps } from "./reader-log"
import type { LogEnvelope } from "./relay-calls"
import { codeOf, type EpochKeysHex, type SpaceState } from "./store"

/** The epoch keys after opening this entry's envelopes for this server, or the problem that stopped it. */
export async function openFor(
	deps: ReaderDeps,
	state: SpaceState,
	entry: LogEntry,
	envelopes: readonly LogEnvelope[],
): Promise<Readonly<Record<string, EpochKeysHex>> | string> {
	const keys = { ...state.epochKeys }
	for (const envelope of envelopes) {
		if (
			envelope.n !== entry.n ||
			envelope.recipient !== deps.accountId ||
			keys[String(envelope.epoch)] !== undefined
		)
			continue
		const commit = commitOf(state, entry, envelope)
		if (commit === undefined) return "envelope:no-commitment"
		try {
			const opened = await openEnvelope({
				recipientPrivateKey: deps.identity.x25519Private,
				recipientId: deps.accountId,
				spaceId: fromHex(state.spaceId),
				epoch: envelope.epoch,
				envelope: envelope.sealed,
				expectedCommit: fromHex(commit),
			})
			keys[String(envelope.epoch)] = {
				spaceKey: toHex(opened.spaceKey),
				indexKey: toHex(opened.indexKey),
			}
		} catch (error) {
			return `envelope:${codeOf(error)}`
		}
	}
	return keys
}

/** The commitment an envelope's keys must match: the epoch's from earlier entries, or this entry's own. */
function commitOf(state: SpaceState, entry: LogEntry, envelope: LogEnvelope): string | undefined {
	const earlier = state.log?.commitments.find(
		(commit) => commit.epoch === envelope.epoch,
	)?.key_commit
	if (earlier !== undefined) return earlier
	return entry.key_commit !== undefined && entry.epoch === envelope.epoch
		? entry.key_commit
		: undefined
}
