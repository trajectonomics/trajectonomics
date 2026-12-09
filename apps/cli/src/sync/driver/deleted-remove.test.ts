import { describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { readSpace, writeSpace } from "../store/tables"
import { admitRequest } from "./admit"
import { inviteTo } from "./invite-create"
import { householdWithBob } from "./member-fixtures.test-support"
import { relayPack } from "./member-relay.test-support"
import { removeMember } from "./member-remove"
import { stubRelay } from "./relay-stubs-testing"
import type { Session } from "./session"
import { ownedRelay } from "./share-fixtures.test-support"
import { createSpace } from "./space-create"
import { device } from "./triggers-shared.test-support"

/** Stores a space as the owner's deletion leaves it: the stored meta the refusals read. */
function storedDeleted(session: Session, spaceId: string): void {
	const row = readSpace(session.db, spaceId)
	if (row === null) throw new Error("the fixture space has no sync state")
	writeSpace(session.db, { ...row, meta: { ...row.meta, deleted: true } })
}

/** The code of a driver's refusal, or undefined when the call did not fail. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

describe("sync remove on a stored-deleted space", () => {
	test("refuses it before any relay call, with or without a dry run", async () => {
		const pack = relayPack()
		const { session, spaceId } = await householdWithBob(pack)
		storedDeleted(session, spaceId)
		const silent: Session = { ...session, relay: stubRelay({}) }
		const removed = await removeMember(silent, { spaceId, accountId: "bob" })
		expect(codeOf(removed)).toBe("sync_space_deleted")
		const dry = await removeMember(silent, { spaceId, accountId: "bob", dryRun: true })
		expect(codeOf(dry)).toBe("sync_space_deleted")
	}, 60_000)
})

describe("admit on a space this device does not hold yet", () => {
	test("is left to the pull, not refused up front", async () => {
		const session = await device(ownedRelay())
		const plan = must(
			await createSpace(session, { kind: "summary", name: "Plan", myName: "Ann", summaries: [] }),
		)
		const invite = must(await inviteTo(session, { spaceId: plan.spaceId }))
		// The invite record stays in the personal space while this device no longer holds the space it names.
		session.db.run("DELETE FROM sync_state WHERE space_id = ?1", [plan.spaceId])
		const silent: Session = { ...session, relay: stubRelay({}) }
		const refused = await admitRequest(silent, { inviteId: invite.inviteId, code: "0" })
		// The pull ran, and the relay that fails every call stopped it.
		expect(codeOf(refused)).toBe("sync_relay_unreachable")
	}, 60_000)
})
