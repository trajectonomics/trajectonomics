import { describe, expect, test } from "bun:test"
import type { JsonObject, LogState, Role } from "@trajectonomics/sync-core"
import { readSpace, writeSpace } from "../store/tables"
import { housekeep } from "./detach"
import { householdWithBob, must } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import type { Session } from "./session"
import { liveRecord } from "./shared"
import { ledgerSpaceOf, personalSpaceOf } from "./spaces"

/** Rewrites the stored log state so this account holds `role` in the space, as a pull that demoted it would leave. */
function setStoredRole(session: Session, spaceId: string, role: Role): void {
	const stored = readSpace(session.db, spaceId)
	if (stored === null) throw new Error("the fixture space holds no stored state")
	const logState = stored.meta.logState as unknown as LogState
	const demoted: LogState = {
		...logState,
		members: logState.members.map((member) =>
			member.account_id === session.keys.accountId ? { ...member, role } : member,
		),
	}
	writeSpace(session.db, {
		...stored,
		meta: { ...stored.meta, logState: demoted as unknown as JsonObject },
	})
}

describe("housekeeping for a demoted ledger holder", () => {
	test("a reader of the ledger space moves its ledger home and stays joined", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		expect(ledgerSpaceOf(session.db)).toBe(spaceId)
		setStoredRole(session, spaceId, "reader")
		expect(must(await housekeep(session, new Set()))).toEqual([])
		expect(ledgerSpaceOf(session.db)).toBe(personal)
		expect(liveRecord(session.db, personal, "sync.ledger", "ledger")).toBeUndefined()
		expect(liveRecord(session.db, personal, "sync.joined", spaceId)).not.toBeUndefined()
		expect(readSpace(session.db, spaceId)).not.toBeNull()
		expect(must(await housekeep(session, new Set()))).toEqual([])
		expect(ledgerSpaceOf(session.db)).toBe(personal)
		expect(liveRecord(session.db, personal, "sync.joined", spaceId)).not.toBeUndefined()
	}, 60_000)

	test("an emergency member of the ledger space moves its ledger home too", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		setStoredRole(session, spaceId, "emergency")
		expect(must(await housekeep(session, new Set()))).toEqual([])
		expect(ledgerSpaceOf(session.db)).toBe(personal)
		expect(liveRecord(session.db, personal, "sync.ledger", "ledger")).toBeUndefined()
		expect(liveRecord(session.db, personal, "sync.joined", spaceId)).not.toBeUndefined()
	}, 60_000)

	test("a writer of the ledger space is untouched", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		setStoredRole(session, spaceId, "writer")
		expect(must(await housekeep(session, new Set()))).toEqual([])
		expect(ledgerSpaceOf(session.db)).toBe(spaceId)
		expect(liveRecord(session.db, personal, "sync.ledger", "ledger")).not.toBeUndefined()
	}, 60_000)
})
