import {
	authorEntry,
	type Envelope,
	type Identity,
	type LogEntry,
	replayLog,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import type { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import type { LogEnvelope } from "../relay/log-calls"
import { randomKeysHex } from "./share-fixtures.test-support"

/** An entry's envelopes as a log page carries them, with the entry's number. */
export function logEnvelopes(n: number, envelopes: readonly Envelope[]): LogEnvelope[] {
	return envelopes.map((envelope) => ({ n, ...envelope }))
}

/** One epoch's keys as `authorEntry` takes them. */
export type EpochKeys = ReadonlyMap<
	number,
	{ readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }
>

/** The inviter adds another member `from-now`, starting epoch 2, and the envelopes that entry carries. */
export async function secondEpoch(args: {
	readonly inviter: Identity
	readonly made: Awaited<ReturnType<typeof newPersonalSpace>>
	readonly epochKeys: EpochKeys
	readonly entries: LogEntry[]
}): Promise<LogEnvelope[]> {
	const replayed = replayLog(args.entries, { spaceId: args.made.spaceId })
	if (!replayed.ok) throw new Error("the fixture's log does not replay")
	const added = await authorEntry({
		state: replayed.state,
		author: { accountId: "inviter", signingSeed: args.inviter.ed25519Seed },
		kind: "add",
		body: {
			account_id: "other",
			public_keys: randomKeysHex(),
			role: "writer",
			history: "from-now",
		},
		epochKeys: args.epochKeys,
		random: cryptoRandom,
	})
	if (isAppError(added) || !added.ok) throw new Error("the fixture's second add was refused")
	args.entries.push(added.entry)
	return logEnvelopes(added.entry.n, added.envelopes)
}
