import { describe, expect, test } from "bun:test"
import type { InviteListing, PendingRequest } from "@trajectonomics/sync-core"
import type { Storage } from "./ports"
import { envelopes, first, metaAt } from "./storage-contract-fixtures"
import { SPACE_ID } from "./test-people"

const ID_A = "a1".repeat(16)
const ID_B = "b2".repeat(16)
const ID_C = "c3".repeat(16)

const invite = (inviteId: string, expiresAt: number): InviteListing => ({
	invite_id: inviteId,
	role: "writer",
	expires_at: expiresAt,
	created_by: "acc-ana",
	request: null,
})

const requestFrom = (accountId: string, receivedAt: number): PendingRequest => ({
	account_id: accountId,
	public_keys: { x25519: "11".repeat(32), ed25519: "22".repeat(32) },
	mac: "m".repeat(43),
	card: "c".repeat(60),
	received_at: receivedAt,
})

/** A space with one log, so an invite row has a space to belong to. */
function spaceWith(makeStorage: () => Storage): Storage {
	const storage = makeStorage()
	storage.space(SPACE_ID).create(metaAt(0, 0), first?.entry as never, envelopes)
	return storage
}

/** The invite rows of a space: unexpired only, by invite id, each as the wire listing holds it. */
export function contractInvites(makeStorage: () => Storage): void {
	describe("the invites a space keeps come back as they were written", () => {
		test("invites lists the unexpired invites only, by invite id, each as a wire listing", () => {
			const space = spaceWith(makeStorage).space(SPACE_ID)
			space.putInvite(invite(ID_B, 5000))
			space.putInvite(invite(ID_A, 5000))
			space.putInvite(invite(ID_C, 100))
			expect(space.invites(1000)).toEqual([invite(ID_A, 5000), invite(ID_B, 5000)])
		})

		test("invite returns an invite whether it has expired or not, and undefined for an id never stored", () => {
			const space = spaceWith(makeStorage).space(SPACE_ID)
			space.putInvite(invite(ID_C, 100))
			expect(space.invite(ID_C)).toEqual(invite(ID_C, 100))
			expect(space.invite(ID_A)).toBeUndefined()
		})

		test("a join request is stored with its received time, and clearing it keeps the invite", () => {
			const space = spaceWith(makeStorage).space(SPACE_ID)
			space.putInvite(invite(ID_A, 5000))
			const asked = requestFrom("acc-ben", 77)
			space.setJoinRequest(ID_A, asked)
			expect(space.invite(ID_A)).toEqual({ ...invite(ID_A, 5000), request: asked })
			expect(space.invites(1000)).toEqual([{ ...invite(ID_A, 5000), request: asked }])
			space.clearJoinRequest(ID_A)
			expect(space.invite(ID_A)).toEqual(invite(ID_A, 5000))
		})

		test("dropInvitesOf drops every invite whose request names the account, with the request, and keeps the rest", () => {
			const space = spaceWith(makeStorage).space(SPACE_ID)
			space.putInvite(invite(ID_A, 5000))
			space.putInvite(invite(ID_B, 5000))
			space.putInvite(invite(ID_C, 5000))
			space.setJoinRequest(ID_A, requestFrom("acc-ben", 1))
			space.setJoinRequest(ID_B, requestFrom("acc-cy", 2))
			space.dropInvitesOf("acc-ben")
			expect(space.invite(ID_A)).toBeUndefined()
			expect(space.invite(ID_B)?.request?.account_id).toBe("acc-cy")
			expect(space.invite(ID_C)).toEqual(invite(ID_C, 5000))
		})

		test("dropExpiredInvites drops the invites that expired at or before the time, and keeps the others", () => {
			const space = spaceWith(makeStorage).space(SPACE_ID)
			space.putInvite(invite(ID_A, 100))
			space.putInvite(invite(ID_B, 5000))
			space.dropExpiredInvites(100)
			expect(space.invite(ID_A)).toBeUndefined()
			expect(space.invite(ID_B)).toEqual(invite(ID_B, 5000))
		})

		test("deleteInvite drops the invite and the request on it", () => {
			const space = spaceWith(makeStorage).space(SPACE_ID)
			space.putInvite(invite(ID_A, 5000))
			space.setJoinRequest(ID_A, requestFrom("acc-ben", 1))
			space.deleteInvite(ID_A)
			expect(space.invite(ID_A)).toBeUndefined()
			expect(space.invites(0)).toEqual([])
		})

		test("deleteSpace drops every invite of the space, and the log stays", () => {
			const storage = spaceWith(makeStorage)
			const space = storage.space(SPACE_ID)
			space.putInvite(invite(ID_A, 5000))
			space.setJoinRequest(ID_A, requestFrom("acc-ben", 1))
			space.deleteSpace({ kind: "deleted", at: 300, notice: null })
			expect(space.invites(0)).toEqual([])
			expect(space.invite(ID_A)).toBeUndefined()
			expect(space.logEntries(-1, 10)).toHaveLength(1)
		})
	})
}
