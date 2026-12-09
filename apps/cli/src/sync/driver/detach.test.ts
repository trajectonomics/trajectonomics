import { describe, expect, test } from "bun:test"
import {
	authorEntry,
	entryHash,
	type LogEntry,
	makeIdentity,
	replayLog,
	toBase64url,
} from "@trajectonomics/sync-core"
import { newPersonalSpace } from "../keys/space"
import { cryptoRandom } from "../random"
import { readSpace, writeSpace } from "../store/tables"
import { pullCycle } from "./cycle"
import { detachSpace, housekeep } from "./detach"
import { logEnvelopes } from "./invited-epoch.test-support"
import { moveLedgerHome } from "./ledger-home"
import { householdWithBob, must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { emptyRelay } from "./relay-stubs-testing"
import { GENERATION } from "./session-testing"
import { reply } from "./share-fixtures.test-support"
import { editSpace, liveRecord, publicKeysHexOf, tombstone } from "./shared"
import { ledgerSpaceOf, personalSpaceOf } from "./spaces"
import { startSpace } from "./start-space"
import { device } from "./triggers-shared.test-support"

describe("detaching a departed space", () => {
	test("a crash after the tombstones: the next run moves the ledger home and drops the space", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		const written = await editSpace(session, personal, [
			tombstone("sync.joined", spaceId),
			tombstone("sync.ledger", "ledger"),
		])
		expect(written).toBeUndefined()
		expect(ledgerSpaceOf(session.db)).toBe(spaceId)
		expect(must(await detachSpace(session, spaceId, "removed"))).toBeUndefined()
		expect(ledgerSpaceOf(session.db)).toBe(personal)
		expect(readSpace(session.db, spaceId)).toBeNull()
		expect(liveRecord(session.db, personal, "sync.joined", spaceId)).toBeUndefined()
		expect(await detachSpace(session, spaceId, "removed")).toBeUndefined()
	}, 60_000)

	test("a crash after the move home: the next run tombstones and drops only", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		moveLedgerHome(session.db, spaceId, personal)
		expect(ledgerSpaceOf(session.db)).toBe(personal)
		expect(readSpace(session.db, spaceId)).not.toBeNull()
		expect(await detachSpace(session, spaceId, "left")).toBeUndefined()
		expect(readSpace(session.db, spaceId)).toBeNull()
		expect(liveRecord(session.db, personal, "sync.joined", spaceId)).toBeUndefined()
		expect(liveRecord(session.db, personal, "sync.ledger", "ledger")).toBeUndefined()
	}, 60_000)
})

describe("housekeeping", () => {
	test("an unnamed ledger space moves home, drops, and is reported as other-device", async () => {
		const pack = relayPack()
		const fixture = await householdWithBob(pack)
		const { session, spaceId } = fixture
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		const written = await editSpace(session, personal, [
			tombstone("sync.joined", spaceId),
			tombstone("sync.ledger", "ledger"),
		])
		expect(written).toBeUndefined()
		const departed = await housekeep(session, new Set([spaceId]))
		expect(departed).toEqual([{ spaceId, reason: "other-device" }])
		expect(ledgerSpaceOf(session.db)).toBe(personal)
		expect(readSpace(session.db, spaceId)).toBeNull()
	}, 60_000)

	test("a space that was never named drops silently", async () => {
		const session = await device(emptyRelay())
		const personal = personalSpaceOf(session.db)
		const stored = personal === null ? null : readSpace(session.db, personal)
		if (stored === null) throw new Error("the fixture has no personal space")
		const stray = "ef".repeat(16)
		writeSpace(session.db, { ...stored, spaceId: stray, kind: "household" })
		expect(await housekeep(session, new Set())).toEqual([])
		expect(readSpace(session.db, stray)).toBeNull()
	}, 60_000)
})

/** A household where `local` is a writer the owner then removes; its pull answers 403 and counts its calls. */
async function removedWriter() {
	const inviter = makeIdentity(cryptoRandom)
	const made = await newPersonalSpace({
		accountId: "inviter",
		identity: inviter,
		random: cryptoRandom,
	})
	const entries: LogEntry[] = [made.genesis]
	const envelopes = [...logEnvelopes(0, made.envelopes)]
	const epochKeys = new Map([[1, { spaceKey: made.spaceKey, indexKey: made.indexKey }]])
	let pulls = 0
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
		pull: async (id) => {
			if (id !== made.spaceId) return reply({ changes: [], cursor: 0, more: false })
			pulls++
			return {
				ok: false,
				code: "sync_relay_refused",
				status: 403,
				error: "not-a-member",
				detail: null,
			}
		},
	})
	const session = await device(pack.relay)
	const author = async (
		kind: "add" | "remove",
		body: Parameters<typeof authorEntry>[0]["body"],
	) => {
		const replayed = replayLog(entries, { spaceId: made.spaceId })
		if (!replayed.ok) throw new Error("the fixture log does not replay")
		const authored = await authorEntry({
			state: replayed.state,
			author: { accountId: "inviter", signingSeed: inviter.ed25519Seed },
			kind,
			body,
			epochKeys,
			random: cryptoRandom,
		})
		if (!authored.ok) throw new Error("the fixture entry was refused")
		entries.push(authored.entry)
		envelopes.push(...logEnvelopes(authored.entry.n, authored.envelopes))
	}
	await author("add", {
		account_id: "local",
		public_keys: publicKeysHexOf(session.keys),
		role: "writer",
		history: "all",
	})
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
	await author("remove", { account_id: "local" })
	return { session, spaceId: made.spaceId, pulls: () => pulls }
}

describe("a departed space in a pull cycle", () => {
	test("its pull is skipped, the cycle does not fail, and it is detached as removed", async () => {
		const fixture = await removedWriter()
		const cycle = must(await pullCycle(fixture.session))
		expect(cycle.departed).toEqual([{ spaceId: fixture.spaceId, reason: "removed" }])
		expect(fixture.pulls()).toBe(0)
		expect(readSpace(fixture.session.db, fixture.spaceId)).toBeNull()
		const personal = personalSpaceOf(fixture.session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		expect(liveRecord(fixture.session.db, personal, "sync.joined", fixture.spaceId)).toBeUndefined()
	}, 60_000)
})
