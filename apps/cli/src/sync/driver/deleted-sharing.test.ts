import { describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { must } from "../../store/testing"
import { writeJoin } from "../store/joins"
import { readSpace, writeSpace } from "../store/tables"
import { acceptSpace } from "./accept"
import { admitRequest } from "./admit"
import { pullCycle } from "./cycle"
import { declineRequest } from "./decline"
import { reportUntoldDeleted } from "./deleted-told"
import { inviteTo } from "./invite-create"
import { pushLeaf } from "./push"
import { emptyRelay, stubRelay } from "./relay-stubs-testing"
import { listRequests } from "./requests"
import type { Session } from "./session"
import { GENERATION, otherWriterAddsAccount } from "./session-testing"
import { ownedRelay, reply } from "./share-fixtures.test-support"
import { liveRecord } from "./shared"
import { createSpace } from "./space-create"
import { personalSpaceOf } from "./spaces"
import { device } from "./triggers-shared.test-support"

/** Stores a space as the owner's deletion leaves it: the stored meta the loads and the skips above read. */
function storedDeleted(session: Session, spaceId: string): void {
	const row = readSpace(session.db, spaceId)
	if (row === null) throw new Error("the fixture space has no sync state")
	writeSpace(session.db, { ...row, meta: { ...row.meta, deleted: true } })
}

/** A summary this account founds, for the tests that need a second space beside its personal one. */
async function summary(session: Session, name = "Plan") {
	return must(await createSpace(session, { kind: "summary", name, myName: "Ann", summaries: [] }))
}

/** The code of a driver's refusal, or undefined when the call did not fail. */
function codeOf(outcome: unknown): string | undefined {
	return isAppError(outcome) ? outcome.body.code : undefined
}

describe("a stored-deleted space on the sharing paths", () => {
	test("invite refuses it before recording or sending anything, on a relay that fails every call", async () => {
		const session = await device(ownedRelay())
		const plan = await summary(session)
		storedDeleted(session, plan.spaceId)
		const silent: Session = { ...session, relay: stubRelay({}) }
		expect(codeOf(await inviteTo(silent, { spaceId: plan.spaceId }))).toBe("sync_space_deleted")
	})

	test("admit refuses it before any relay call, on a relay that fails every call", async () => {
		const session = await device(ownedRelay())
		const plan = await summary(session)
		const invite = must(await inviteTo(session, { spaceId: plan.spaceId }))
		storedDeleted(session, plan.spaceId)
		const silent: Session = { ...session, relay: stubRelay({}) }
		const refused = await admitRequest(silent, { inviteId: invite.inviteId, code: "0" })
		expect(codeOf(refused)).toBe("sync_space_deleted")
	})

	test("decline withdraws no invite at the relay for it, and still tombstones the local record", async () => {
		const session = await device(ownedRelay())
		const plan = await summary(session)
		const invite = must(await inviteTo(session, { spaceId: plan.spaceId }))
		storedDeleted(session, plan.spaceId)
		let withdrawals = 0
		const relay = ownedRelay({
			deleteInvite: async () => {
				withdrawals += 1
				return { ok: false, code: "sync_relay_unreachable" }
			},
		})
		const declining: Session = { ...session, relay }
		expect(must(await declineRequest(declining, { inviteId: invite.inviteId }))).toEqual({
			spaceId: plan.spaceId,
			inviteId: invite.inviteId,
			declined: true,
		})
		expect(withdrawals).toBe(0)
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		expect(liveRecord(session.db, personal, "sync.invite", invite.inviteId)).toBeUndefined()
	})

	test("requests lists no invites of it, and lists the live space beside it", async () => {
		const session = await device(ownedRelay())
		const deleted = await summary(session, "Plan")
		const live = await summary(session, "Live")
		storedDeleted(session, deleted.spaceId)
		const calls: string[] = []
		const relay = ownedRelay({
			me: async () =>
				reply({
					account_id: "local",
					generation: GENERATION,
					keys: null,
					keys_held: false,
					spaces: [
						{ space_id: deleted.spaceId, role: "owner" },
						{ space_id: live.spaceId, role: "owner" },
					],
				}),
			listInvites: async (spaceId) => {
				calls.push(spaceId)
				return reply({ invites: [] })
			},
		})
		const listing: Session = { ...session, relay }
		expect(must(await listRequests(listing)).requests).toEqual([])
		expect(calls).toEqual([live.spaceId])
	})

	test("a pull skips the deleted joined space and still pulls the ledger space", async () => {
		const session = await device(ownedRelay())
		const plan = await summary(session)
		storedDeleted(session, plan.spaceId)
		const unreachable = { ok: false, code: "sync_relay_unreachable" } as const
		const calls: string[] = []
		const relay = stubRelay({
			me: async () =>
				reply({
					account_id: "local",
					generation: GENERATION,
					keys: null,
					keys_held: false,
					spaces: [],
				}),
			readLog: async (spaceId) => {
				calls.push(`readLog:${spaceId}`)
				return spaceId === plan.spaceId
					? unreachable
					: reply({ entries: [], envelopes: [], more: false })
			},
			pull: async (spaceId) => {
				calls.push(`pull:${spaceId}`)
				return spaceId === plan.spaceId
					? unreachable
					: reply({ changes: [], cursor: 0, more: false })
			},
		})
		const pulling: Session = { ...session, relay }
		must(await pullCycle(pulling))
		expect(must(await reportUntoldDeleted(pulling))).toEqual([plan.spaceId])
		expect(must(await reportUntoldDeleted(pulling))).toEqual([])
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		expect(calls).toContain(`readLog:${personal}`)
		expect(calls).toContain(`pull:${personal}`)
		expect(calls.some((call) => call.endsWith(plan.spaceId))).toBe(false)
		expect(readSpace(session.db, plan.spaceId)?.meta.deleted).toBe(true)
	})

	test("accept refuses a space already stored as deleted, before any relay call", async () => {
		const session = await device(ownedRelay())
		const plan = await summary(session)
		const invite = must(await inviteTo(session, { spaceId: plan.spaceId }))
		storedDeleted(session, plan.spaceId)
		writeJoin(session.db, {
			spaceId: plan.spaceId,
			inviteId: invite.inviteId,
			genesis: "genesis",
			inviter: "inviter",
			requestedAt: 0,
		})
		const silent: Session = { ...session, relay: stubRelay({}) }
		expect(codeOf(await acceptSpace(silent, { spaceId: plan.spaceId, code: "0" }))).toBe(
			"sync_space_deleted",
		)
	})

	test("a push that fails after the deletion was committed marks nothing told; the next pull tells it once", async () => {
		const session = await device(ownedRelay())
		const plan = await summary(session)
		storedDeleted(session, plan.spaceId)
		otherWriterAddsAccount(session.home, "Savings")
		const failing: Session = { ...session, relay: emptyRelay() }
		expect(codeOf(await pushLeaf(failing))).toBe("sync_relay_unreachable")
		expect(readSpace(session.db, plan.spaceId)?.meta.deleted).toBe(true)
		expect(readSpace(session.db, plan.spaceId)?.meta.deletedTold).toBe(false)
		must(await pullCycle(failing))
		expect(must(await reportUntoldDeleted(failing))).toEqual([plan.spaceId])
		expect(readSpace(session.db, plan.spaceId)?.meta.deletedTold).toBe(true)
		must(await pullCycle(failing))
		expect(must(await reportUntoldDeleted(failing))).toEqual([])
	})
})
