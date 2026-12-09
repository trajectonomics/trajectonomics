import { describe, expect, it } from "bun:test"
import { entryHash, toBase64url } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { refused } from "../relay/reply"
import { readJoin, writeJoin } from "../store/joins"
import { readSpace } from "../store/tables"
import { acceptSpace } from "./accept"
import { invitedLog } from "./invited-log.test-support"
import { emptyRelay } from "./relay-stubs-testing"
import { codeMatches } from "./safety-code"
import type { Session } from "./session"
import { liveRecord } from "./shared"
import { ledgerSpaceOf, personalSpaceOf } from "./spaces"
import { device, NOW } from "./triggers-shared.test-support"

/** The join request this device sent for the fixture space, naming `inviter` as the link did. */
function joinedWith(session: Session, spaceId: string, genesisHash: Uint8Array, inviter: string) {
	writeJoin(session.db, {
		spaceId,
		inviteId: "ef".repeat(16),
		genesis: toBase64url(genesisHash),
		inviter,
		requestedAt: NOW(),
	})
}

describe("accept, on a log a relay serves from memory", () => {
	it("refuses with sync_missing_epoch_key when a later epoch's envelope is withheld, and writes nothing", async () => {
		const session = await device(emptyRelay())
		const fixture = await invitedLog(session, { secondEpoch: true, withholdEpoch: 2 })
		joinedWith(session, fixture.spaceId, entryHash(fixture.genesis), "inviter")
		const result = await acceptSpace(
			{ ...session, relay: fixture.relay },
			{ spaceId: fixture.spaceId, code: fixture.inviterCode },
		)
		expect(isAppError(result) && result.body.code).toBe("sync_missing_epoch_key")
		expect(readSpace(session.db, fixture.spaceId)).toBeNull()
		expect(readJoin(session.db, fixture.spaceId)).not.toBeNull()
	})

	it("refuses with sync_space_untrusted when the inviter the link names is missing from the log", async () => {
		const session = await device(emptyRelay())
		const fixture = await invitedLog(session)
		joinedWith(session, fixture.spaceId, entryHash(fixture.genesis), "mallory")
		const result = await acceptSpace(
			{ ...session, relay: fixture.relay },
			{ spaceId: fixture.spaceId, code: fixture.inviterCode },
		)
		expect(isAppError(result) && result.body.code).toBe("sync_space_untrusted")
		expect(readSpace(session.db, fixture.spaceId)).toBeNull()
	})

	it("resumes after a failure past the ledger move: the retry writes the pointer and drops the join row", async () => {
		const session = await device(emptyRelay())
		const fixture = await invitedLog(session, { withSpaceRecord: true })
		joinedWith(session, fixture.spaceId, entryHash(fixture.genesis), "inviter")
		let householdPulls = 0
		const relay = {
			...fixture.relay,
			pull: async (spaceId: string, cursor: number, limit: number) => {
				if (spaceId === fixture.spaceId) {
					householdPulls++
					if (householdPulls === 2) return refused(503, "unavailable", null)
				}
				return fixture.relay.pull(spaceId, cursor, limit)
			},
		}
		const attempt = { ...session, relay }
		const input = { spaceId: fixture.spaceId, code: fixture.inviterCode }
		const first = await acceptSpace(attempt, input)
		expect(isAppError(first) && first.body.code).toBe("sync_relay_refused")
		expect(ledgerSpaceOf(session.db)).toBe(fixture.spaceId)
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		expect(liveRecord(session.db, personal, "sync.ledger", "ledger")).toBeUndefined()
		expect(readJoin(session.db, fixture.spaceId)).not.toBeNull()

		const retried = await acceptSpace(attempt, input)
		if (isAppError(retried)) throw new Error(`the retry was refused: ${retried.body.code}`)
		const pointer = liveRecord(session.db, personal, "sync.ledger", "ledger")
		expect(pointer?.fields["space_id"]?.[0]).toBe(fixture.spaceId)
		expect(readJoin(session.db, fixture.spaceId)).toBeNull()
	})
})

describe("the safety code a person types", () => {
	it("matches the same digits with white space, and nothing with any other character", () => {
		expect(codeMatches("1234 5678", "12345678")).toBe(true)
		expect(codeMatches("1234x5678", "1234")).toBe(false)
		expect(codeMatches("12ab34", "1234")).toBe(false)
	})
})
