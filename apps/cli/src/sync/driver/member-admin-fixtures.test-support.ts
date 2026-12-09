import {
	authorEntry,
	entryHash,
	type LogEntry,
	makeIdentity,
	replayLog,
	toBase64url,
	toHex,
} from "@trajectonomics/sync-core"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { logEnvelopes } from "./invited-epoch.test-support"
import type { RelayPack } from "./member-relay.test-support"
import { relayPack } from "./member-relay.test-support"
import type { Session } from "./session"
import { GENERATION } from "./session-testing"
import { reply } from "./share-fixtures.test-support"
import { editSpace, publicKeysHexOf } from "./shared"
import { personalSpaceOf } from "./spaces"
import { startSpace } from "./start-space"
import { device } from "./triggers-shared.test-support"

/** A space `local` holds as an admin (not its owner), with `cy` an admin too, stood up from `inviter`'s log. */
export async function adminSpace(): Promise<{
	readonly session: Session
	readonly spaceId: string
}> {
	const inviter = makeIdentity(cryptoRandom)
	const made = await newPersonalSpace({
		accountId: "inviter",
		identity: inviter,
		random: cryptoRandom,
	})
	const entries: LogEntry[] = [made.genesis]
	const envelopes = [...logEnvelopes(0, made.envelopes)]
	const epochKeys = new Map([[1, { spaceKey: made.spaceKey, indexKey: made.indexKey }]])
	const cy = makeIdentity(cryptoRandom)
	const pack: RelayPack = relayPack({
		readLog: async (id, after) =>
			reply(
				id === made.spaceId
					? {
							entries: entries.filter((entry) => after === undefined || entry.n > after),
							envelopes,
							more: false,
						}
					: { entries: [], envelopes: [], more: false },
			),
	})
	const session = await device(pack.relay)
	pack.spaceId = made.spaceId
	const addAdmin = async (
		accountId: string,
		publicKeys: { readonly x25519: string; readonly ed25519: string },
	): Promise<void> => {
		const replayed = replayLog(entries, { spaceId: made.spaceId })
		if (!replayed.ok) throw new Error("the fixture log does not replay")
		const added = await authorEntry({
			state: replayed.state,
			author: { accountId: "inviter", signingSeed: inviter.ed25519Seed },
			kind: "add",
			body: {
				account_id: accountId,
				public_keys: publicKeys,
				role: "admin",
				history: "all",
			},
			epochKeys,
			random: cryptoRandom,
		})
		if (!added.ok) throw new Error("the fixture add was refused")
		entries.push(added.entry)
		envelopes.push(...logEnvelopes(added.entry.n, added.envelopes))
	}
	await addAdmin("local", publicKeysHexOf(session.keys))
	await addAdmin("cy", { x25519: toHex(cy.x25519Public), ed25519: toHex(cy.ed25519Public) })
	const started = await startSpace(session, made.spaceId, "household", {
		entries,
		envelopes,
		generation: GENERATION,
	})
	if (started !== undefined)
		throw new Error(`the fixture space did not start: ${started.body.code}`)
	const personal = personalSpaceOf(session.db)
	if (personal === null) throw new Error("the fixture has no personal space")
	const joined = await editSpace(session, personal, [
		{
			type: "sync.joined",
			id: made.spaceId,
			field: "genesis",
			value: toBase64url(entryHash(made.genesis)),
		},
		{ type: "sync.joined", id: made.spaceId, field: "inviter", value: "inviter" },
		{ type: "sync.joined", id: made.spaceId, field: "kind", value: "household" },
	])
	if (joined !== undefined) throw new Error("the fixture's joined record did not write")
	return { session, spaceId: made.spaceId }
}
