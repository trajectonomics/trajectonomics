import { describe, expect, it } from "bun:test"
import { type InviteListing, parseInviteLink, toBase64url } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { cryptoRandom } from "../random"
import { admitRequest } from "./admit"
import { declineRequest } from "./decline"
import { type InviteMade, inviteTo } from "./invite-create"
import { membersOf } from "./members-list"
import { listRequests } from "./requests"
import { GENERATION } from "./session-testing"
import { listingOf, ownedRelay, reply } from "./share-fixtures.test-support"
import { inviteeRequest } from "./share-request-fixtures.test-support"
import { editSpace } from "./shared"
import { type CreatedSpace, createSpace } from "./space-create"
import { personalSpaceOf } from "./spaces"
import { spacesOf } from "./spaces-list"
import { device } from "./triggers-shared.test-support"

/** The value a driver call gave, or the test fails with the refusal's code. */
function must<T>(value: T | AppError): T {
	if (isAppError(value)) throw new Error(`the call was refused: ${value.body.code}`)
	return value as T
}

/** A household this account founds, for the tests that need one. */
async function household(session: Parameters<typeof createSpace>[0]): Promise<CreatedSpace> {
	return must(
		await createSpace(session, { kind: "household", name: "Home", myName: "Ann", summaries: [] }),
	)
}

describe("the sharing driver, on a relay that keeps each space's log in memory", () => {
	it("founds a household that lists as the ledger, with this account as its owner and only member", async () => {
		const session = await device(ownedRelay())
		const made = await household(session)
		expect(made).toEqual({ spaceId: made.spaceId, kind: "household", name: "Home" })
		const row = must(await spacesOf(session)).find((space) => space.spaceId === made.spaceId)
		expect(row).toMatchObject({
			kind: "household",
			name: "Home",
			role: "owner",
			members: 1,
			ledger: true,
			waiting: null,
		})
		const members = must(await membersOf(session, made.spaceId))
		expect(members).toEqual([
			expect.objectContaining({
				role: "owner",
				name: "Ann",
				you: true,
				accountId: session.keys.accountId,
			}),
		])
	})

	it("refuses a summary that names one type twice, before anything is posted", async () => {
		const session = await device(ownedRelay())
		const refused = await createSpace(session, {
			kind: "summary",
			name: "Plan",
			myName: "Ann",
			summaries: ["openretire.plan-summary", "openretire.plan-summary"],
		})
		expect(isAppError(refused) && refused.body.code).toBe("invalid_input")
		expect(must(await spacesOf(session)).map((space) => space.kind)).toEqual(["personal"])
	})

	it("offers a writer with every epoch for a household and a reader for a summary, unless the invite names its own terms", async () => {
		const session = await device(ownedRelay())
		const home = await household(session)
		const plan = must(
			await createSpace(session, { kind: "summary", name: "Plan", myName: "Ann", summaries: [] }),
		)
		const writer = must(await inviteTo(session, { spaceId: home.spaceId }))
		const reader = must(await inviteTo(session, { spaceId: plan.spaceId }))
		const named = must(
			await inviteTo(session, { spaceId: plan.spaceId, role: "writer", history: "from-now" }),
		)
		expect([writer, reader, named].map(({ role, history }) => ({ role, history }))).toEqual([
			{ role: "writer", history: "all" },
			{ role: "reader", history: "all" },
			{ role: "writer", history: "from-now" },
		])
		expect(parseInviteLink(writer.link).spaceId).toBe(home.spaceId)
	})

	it("declines a request: the invite is forgotten, and a later admit of it finds no request", async () => {
		const session = await device(ownedRelay())
		const home = await household(session)
		const invite: InviteMade = must(await inviteTo(session, { spaceId: home.spaceId }))
		expect(must(await declineRequest(session, { inviteId: invite.inviteId }))).toEqual({
			spaceId: home.spaceId,
			inviteId: invite.inviteId,
			declined: true,
		})
		const later = await admitRequest(session, { inviteId: invite.inviteId, code: "0" })
		expect(isAppError(later) && later.body.code).toBe("sync_request_unknown")
	})

	it("marks an expired invite expired in requests, and admit refuses it", async () => {
		const inviteId = "cd".repeat(16)
		const spaceId = "ab".repeat(16)
		const secret = cryptoRandom(32)
		const expired = Date.parse("2026-01-01T00:00:00.000Z")
		const listing: InviteListing[] = [listingOf(inviteId, expired, inviteeRequest(secret, spaceId))]
		const session = await device(
			ownedRelay({
				me: async () =>
					reply({
						account_id: "local",
						generation: GENERATION,
						keys: null,
						keys_held: false,
						spaces: [{ space_id: spaceId, role: "owner" }],
					}),
				listInvites: async () => reply({ invites: listing }),
			}),
		)
		const personal = personalSpaceOf(session.db)
		if (personal === null) throw new Error("the fixture has no personal space")
		const written = await editSpace(session, personal, [
			{ type: "sync.invite", id: inviteId, field: "space_id", value: spaceId },
			{ type: "sync.invite", id: inviteId, field: "secret", value: toBase64url(secret) },
			{ type: "sync.invite", id: inviteId, field: "role", value: "reader" },
			{ type: "sync.invite", id: inviteId, field: "history", value: "all" },
			{ type: "sync.invite", id: inviteId, field: "expires_at", value: expired },
		])
		if (written !== undefined) throw new Error("the fixture's invite record did not write")
		expect(must(await listRequests(session)).requests).toEqual([
			{ status: "refused", inviteId, spaceId, reason: "expired" },
		])
		const refusedAdmit = await admitRequest(session, { inviteId, code: "0" })
		expect(isAppError(refusedAdmit) && refusedAdmit.body.code).toBe("sync_invite_expired")
	})

	it("lists a pending request for an invite this device made, with the invitee's name, role and safety code", async () => {
		let spaceId = ""
		let listing: InviteListing[] = []
		const session = await device(
			ownedRelay({
				me: async () =>
					reply({
						account_id: "local",
						generation: GENERATION,
						keys: null,
						keys_held: false,
						spaces: [{ space_id: spaceId, role: "owner" }],
					}),
				listInvites: async () => reply({ invites: listing }),
			}),
		)
		const plan = must(
			await createSpace(session, { kind: "summary", name: "Plan", myName: "Ann", summaries: [] }),
		)
		spaceId = plan.spaceId
		const invite = must(await inviteTo(session, { spaceId: plan.spaceId }))
		const secret = parseInviteLink(invite.link).secret
		listing = [listingOf(invite.inviteId, invite.expiresAt, inviteeRequest(secret, plan.spaceId))]
		const listed = must(await listRequests(session))
		expect(listed.requests).toEqual([
			expect.objectContaining({
				status: "pending",
				inviteId: invite.inviteId,
				spaceId: plan.spaceId,
				spaceName: "Plan",
				role: "reader",
				history: "all",
				name: "Ann",
			}),
		])
	})
})
