import { describe, expect, test } from "bun:test"
import {
	authorEntry,
	entryHash,
	type LogEntry,
	makeIdentity,
	replayLog,
	toBase64url,
} from "@trajectonomics/sync-core"
import { fail, isAppError } from "../../errors"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { readSpace } from "../store/tables"
import { logEnvelopes } from "./invited-epoch.test-support"
import { dropSpaceRows } from "./ledger-home"
import { householdWithBob } from "./member-fixtures.test-support"
import { leaveSpace, removedMeanwhile } from "./member-leave"
import { relayPack } from "./member-relay.test-support"
import { emptyRelay } from "./relay-stubs-testing"
import { freshHome, GENERATION, makeKeys, sessionOn } from "./session-testing"
import { ownedRelay, reply } from "./share-fixtures.test-support"
import { editSpace, liveRecord, publicKeysHexOf } from "./shared"
import { personalSpaceOf } from "./spaces"
import { startSpace } from "./start-space"
import { device, NOW } from "./triggers-shared.test-support"

/** The refusal code a driver call gave, or undefined when it succeeded. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

/** A household an inviter founded holding `member` as a writer, started on this device with its joined record. */
async function memberSpace(member: string) {
	const inviter = makeIdentity(cryptoRandom)
	const made = await newPersonalSpace({
		accountId: "inviter",
		identity: inviter,
		random: cryptoRandom,
	})
	const entries: LogEntry[] = [made.genesis]
	const envelopes = [...logEnvelopes(0, made.envelopes)]
	const epochKeys = new Map([[1, { spaceKey: made.spaceKey, indexKey: made.indexKey }]])
	const pack = relayPack({
		readLog: async (id, after) =>
			reply(
				id === made.spaceId
					? {
							entries: entries.filter((e) => after === undefined || e.n > after),
							envelopes,
							more: false,
						}
					: { entries: [], envelopes: [], more: false },
			),
	})
	const session = await device(pack.relay)
	const replayed = replayLog(entries, { spaceId: made.spaceId })
	if (!replayed.ok) throw new Error("the fixture log does not replay")
	const added = await authorEntry({
		state: replayed.state,
		author: { accountId: "inviter", signingSeed: inviter.ed25519Seed },
		kind: "add",
		body: {
			account_id: member,
			public_keys: publicKeysHexOf(session.keys),
			role: "writer",
			history: "all",
		},
		epochKeys,
		random: cryptoRandom,
	})
	if (!added.ok) throw new Error("the fixture add was refused")
	entries.push(added.entry)
	envelopes.push(...logEnvelopes(added.entry.n, added.envelopes))
	const started = await startSpace(session, made.spaceId, "household", {
		entries: [...entries],
		envelopes: [...envelopes],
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
	return { session, spaceId: made.spaceId, personal }
}

describe("sync leave refusals", () => {
	test("not set up", async () => {
		const session = sessionOn(freshHome(), await makeKeys("local"), emptyRelay(), NOW)
		expect(codeOf(await leaveSpace(session, "ab".repeat(16)))).toBe("sync_not_set_up")
	})

	test("no such space", async () => {
		const session = await device(ownedRelay())
		expect(codeOf(await leaveSpace(session, "cd".repeat(16)))).toBe("sync_no_such_space")
	})

	test("the personal space", async () => {
		const session = await device(ownedRelay())
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		expect(codeOf(await leaveSpace(session, personal))).toBe("sync_personal_space")
	})

	test("not a member", async () => {
		const fixture = await memberSpace("cy")
		expect(codeOf(await leaveSpace(fixture.session, fixture.spaceId))).toBe("sync_no_such_member")
	}, 60_000)

	test("the owner cannot leave", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		expect(codeOf(await leaveSpace(fixture.session, fixture.spaceId))).toBe(
			"sync_owner_cannot_leave",
		)
	}, 60_000)
})

describe("sync leave", () => {
	test("a writer leaves a space that is not the ledger: it detaches and drops it, with no move", async () => {
		const fixture = await memberSpace("local")
		const out = await leaveSpace(fixture.session, fixture.spaceId)
		if (isAppError(out)) throw new Error(`the leave was refused: ${out.body.code}`)
		expect(out).toEqual({
			spaceId: fixture.spaceId,
			kind: "household",
			n: 2,
			ledgerMoved: false,
		})
		expect(readSpace(fixture.session.db, fixture.spaceId)).toBeNull()
		expect(
			liveRecord(fixture.session.db, fixture.personal, "sync.joined", fixture.spaceId),
		).toBeUndefined()
	}, 60_000)

	test("a not-set-up append goes on to the detach only when the space is already gone", async () => {
		const fixture = await memberSpace("local")
		const { session, spaceId } = fixture
		expect(removedMeanwhile(session, spaceId, fail("sync_not_set_up"))).toBe(false)
		expect(removedMeanwhile(session, spaceId, fail("sync_no_such_member"))).toBe(true)
		dropSpaceRows(session.db, spaceId)
		expect(removedMeanwhile(session, spaceId, fail("sync_not_set_up"))).toBe(true)
	}, 60_000)
})
