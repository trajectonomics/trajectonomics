import type { Identity, LogEntry, PulledChange, PullResponse } from "@trajectonomics/sync-core"
import type { newPersonalSpace } from "../keys/space"
import type { LogEnvelope } from "../relay/log-calls"
import type { RelayReply } from "../relay/transport"
import { type EpochKeys, secondEpoch } from "./invited-epoch.test-support"
import { spaceRecordChanges } from "./invited-record.test-support"
import type { Session } from "./session"
import { reply } from "./share-fixtures.test-support"

/** What an invited log adds beyond the genesis and this account's `add`: a later epoch, a withheld envelope, the space record. */
export type InvitedOptions = {
	/** A second member added `from-now` by the inviter, starting epoch 2. */
	readonly secondEpoch?: boolean
	/** Drop this epoch's envelope to this account, as a withholding relay would. */
	readonly withholdEpoch?: number
	/** Serve a sealed `sync.space` record (name "Home", kind household) on pull, the inviter's own write. */
	readonly withSpaceRecord?: boolean
}

/** A pull route serving `pulled` (seq from 1) for one space and nothing for the rest. */
export function pullPart(
	spaceId: string,
	pulled: readonly PulledChange[],
): (id: string, cursor: number) => Promise<RelayReply<PullResponse>> {
	return async (id: string, cursor: number) =>
		reply(
			id === spaceId
				? {
						changes: pulled.filter((change) => change.seq > cursor),
						cursor: pulled.length,
						more: false,
					}
				: { changes: [], cursor: 0, more: false },
		)
}

/** The log and envelopes after the options, and the pull changes when the space record is served. `entries` gains the second add. */
export async function extendedLog(args: {
	readonly session: Session
	readonly inviter: Identity
	readonly made: Awaited<ReturnType<typeof newPersonalSpace>>
	readonly epochKeys: EpochKeys
	readonly entries: LogEntry[]
	readonly envelopes: LogEnvelope[]
	readonly options: InvitedOptions
}): Promise<{ readonly envelopes: LogEnvelope[]; readonly pulled: PulledChange[] }> {
	let envelopes = args.envelopes
	if (args.options.secondEpoch === true) {
		envelopes = [...envelopes, ...(await secondEpoch(args))]
	}
	if (args.options.withholdEpoch !== undefined) {
		const epoch = args.options.withholdEpoch
		const accountId = args.session.keys.accountId
		envelopes = envelopes.filter((e) => !(e.recipient === accountId && e.epoch === epoch))
	}
	const pulled =
		args.options.withSpaceRecord === true
			? await spaceRecordChanges(args.inviter, args.made, args.entries)
			: []
	return { envelopes, pulled }
}
