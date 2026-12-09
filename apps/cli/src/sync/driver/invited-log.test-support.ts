import {
	authorEntry,
	type LogEntry,
	makeIdentity,
	replayLog,
	safetyCode,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import type { RelayClient } from "../relay/client"
import type { LogEnvelope } from "../relay/log-calls"
import type { Session } from "./session"
import { ownedRelay, reply } from "./share-fixtures.test-support"
import { publicKeysHexOf } from "./shared"

/**
 * A space an inviter founded, with this device's account admitted by an `add` the inviter wrote (ADR 0004, decision 2). The
 * relay serves that log and its envelopes, and the inviter's safety code is the one the accept must read.
 */
export async function invitedLog(session: Session): Promise<{
	readonly relay: RelayClient
	readonly spaceId: string
	readonly genesis: LogEntry
	readonly inviterCode: string
}> {
	const inviter = makeIdentity(cryptoRandom)
	const made = await newPersonalSpace({
		accountId: "inviter",
		identity: inviter,
		random: cryptoRandom,
	})
	const replayed = replayLog([made.genesis], { spaceId: made.spaceId })
	if (!replayed.ok) throw new Error("the fixture's genesis does not replay")
	const mine = publicKeysHexOf(session.keys)
	const added = await authorEntry({
		state: replayed.state,
		author: { accountId: "inviter", signingSeed: inviter.ed25519Seed },
		kind: "add",
		body: {
			account_id: session.keys.accountId,
			public_keys: { x25519: mine.x25519, ed25519: mine.ed25519 },
			role: "writer",
			history: "all",
		},
		epochKeys: new Map([[1, { spaceKey: made.spaceKey, indexKey: made.indexKey }]]),
		random: cryptoRandom,
	})
	if (isAppError(added) || !added.ok) throw new Error("the fixture's add was refused")
	const entries: LogEntry[] = [made.genesis, added.entry]
	const envelopes: LogEnvelope[] = [
		...made.envelopes.map((envelope) => ({
			n: 0,
			recipient: envelope.recipient,
			epoch: envelope.epoch,
			sealed: envelope.sealed,
		})),
		...added.envelopes.map((envelope) => ({
			n: 1,
			recipient: envelope.recipient,
			epoch: envelope.epoch,
			sealed: envelope.sealed,
		})),
	]
	const relay = ownedRelay({
		readLog: async (spaceId, after) =>
			reply(
				spaceId === made.spaceId
					? {
							entries: entries.filter((entry) => after === undefined || entry.n > after),
							envelopes,
							more: false,
						}
					: { entries: [], envelopes: [], more: false },
			),
	})
	return {
		relay,
		spaceId: made.spaceId,
		genesis: made.genesis,
		inviterCode: safetyCode({ x25519: inviter.x25519Public, ed25519: inviter.ed25519Public }),
	}
}
