import { describe, expect, test } from "bun:test"
import { validateInvitesResponse } from "@trajectonomics/sync-core"
import {
	cancelInvite,
	createInvite,
	idOf,
	listInvites,
	NOW,
	remove,
	spaceWith,
	team,
} from "./test-support"

const DAY = 86_400_000
const WEEK = 7 * DAY
const ID_A = "a1".repeat(16)
const ID_B = "b2".repeat(16)
const GENERATION = /^[0-9a-f]{32}$/

describe("POST /v1/spaces/{id}/invites", () => {
	test("the owner registers an invite and gets its id and stored expiry, with the generation", () => {
		const { relay } = spaceWith(...team())
		const reply = createInvite(relay, "ana", {
			invite_id: ID_A,
			role: "writer",
			expires_at: NOW + DAY,
		})
		expect(reply.status).toBe(200)
		expect(reply.body).toEqual({ invite_id: ID_A, expires_at: NOW + DAY })
		expect(reply.headers["Sync-Generation"]).toMatch(GENERATION)
	})

	test("an expiry past seven days is stored as seven days from now", () => {
		const { relay } = spaceWith(...team())
		const body = { invite_id: ID_A, role: "reader", expires_at: NOW + 30 * DAY }
		expect(createInvite(relay, "ana", body).body).toEqual({
			invite_id: ID_A,
			expires_at: NOW + WEEK,
		})
	})

	test("an expiry that is not after now is 400 expired, naming expires_at", () => {
		const { relay } = spaceWith(...team())
		const reply = createInvite(relay, "ana", { invite_id: ID_A, role: "writer", expires_at: NOW })
		expect(reply.status).toBe(400)
		expect(reply.body).toEqual({ error: "bad-request", code: "expired", field: "expires_at" })
	})

	test("a body sync-core refuses is 400 bad-request, naming the field", () => {
		const { relay } = spaceWith(...team())
		const reply = createInvite(relay, "ana", {
			invite_id: "xyz",
			role: "writer",
			expires_at: NOW + DAY,
		})
		expect(reply.status).toBe(400)
		expect(reply.body).toMatchObject({ error: "bad-request", field: "invite_id" })
	})

	test("only the owner may grant admin: an admin gets 403 forbidden for an admin invite", () => {
		const { relay } = spaceWith(...team())
		const body = { invite_id: ID_A, role: "admin", expires_at: NOW + DAY }
		expect(createInvite(relay, "ben", body)).toMatchObject({
			status: 403,
			body: { error: "forbidden" },
		})
		expect(createInvite(relay, "ana", body).status).toBe(200)
	})

	test("an admin may grant writer and reader invites", () => {
		const { relay } = spaceWith(...team())
		expect(
			createInvite(relay, "ben", { invite_id: ID_A, role: "writer", expires_at: NOW + DAY }).status,
		).toBe(200)
		expect(
			createInvite(relay, "ben", { invite_id: ID_B, role: "reader", expires_at: NOW + DAY }).status,
		).toBe(200)
	})

	test("an invite id already stored in the space is 409 invite-exists", () => {
		const { relay } = spaceWith(...team())
		const body = { invite_id: ID_A, role: "writer", expires_at: NOW + DAY }
		createInvite(relay, "ana", body)
		expect(createInvite(relay, "ana", body)).toMatchObject({
			status: 409,
			body: { error: "invite-exists" },
		})
	})

	test("the 21st open invite is 409 too-many-invites, and an expired invite doesn't count", () => {
		const { relay } = spaceWith(...team())
		for (let n = 1; n <= 20; n += 1) {
			const body = { invite_id: idOf(n), role: "writer", expires_at: NOW + DAY }
			expect(createInvite(relay, "ana", body).status).toBe(200)
		}
		const twentyFirst = { invite_id: idOf(21), role: "writer", expires_at: NOW + DAY }
		expect(createInvite(relay, "ana", twentyFirst)).toMatchObject({
			status: 409,
			body: { error: "too-many-invites" },
		})
		relay.clock.now = NOW + 2 * DAY
		expect(createInvite(relay, "ana", { ...twentyFirst, expires_at: NOW + 3 * DAY }).status).toBe(
			200,
		)
	})

	test("a writer and a reader are 403 forbidden, and a former member is 403 with the generation", () => {
		const { relay } = spaceWith(...team(), remove("ana", "cy", 2))
		const body = { invite_id: ID_A, role: "reader", expires_at: NOW + DAY }
		expect(createInvite(relay, "dee", body)).toMatchObject({
			status: 403,
			body: { error: "forbidden" },
		})
		const former = createInvite(relay, "cy", body)
		expect(former).toMatchObject({ status: 403, body: { error: "forbidden" } })
		expect(former.headers["Sync-Generation"]).toMatch(GENERATION)
	})

	test("a stranger gets 404 with no generation, and creates nothing", () => {
		const { relay } = spaceWith(...team())
		const body = { invite_id: ID_A, role: "writer", expires_at: NOW + DAY }
		const reply = createInvite(relay, "ed", body)
		expect(reply).toMatchObject({ status: 404, body: { error: "not-found" } })
		expect(reply.headers).toEqual({})
		expect(createInvite(relay, "ana", body).status).toBe(200)
	})
})

describe("GET /v1/spaces/{id}/invites", () => {
	test("lists the unexpired invites in id order, each with its request or null, and passes sync-core's validator", () => {
		const { relay } = spaceWith(...team())
		createInvite(relay, "ana", { invite_id: ID_B, role: "reader", expires_at: NOW + DAY })
		createInvite(relay, "ana", { invite_id: ID_A, role: "writer", expires_at: NOW + DAY })
		const reply = listInvites(relay, "ben")
		expect(reply.status).toBe(200)
		expect(validateInvitesResponse(reply.body).ok).toBe(true)
		expect(reply.body).toEqual({
			invites: [
				{
					invite_id: ID_A,
					role: "writer",
					expires_at: NOW + DAY,
					created_by: "acc-ana",
					request: null,
				},
				{
					invite_id: ID_B,
					role: "reader",
					expires_at: NOW + DAY,
					created_by: "acc-ana",
					request: null,
				},
			],
		})
		relay.clock.now = NOW + 2 * DAY
		expect(listInvites(relay, "ana").body).toEqual({ invites: [] })
	})

	test("a reader is 403 forbidden, and a stranger is 404 with no generation", () => {
		const { relay } = spaceWith(...team())
		expect(listInvites(relay, "dee").status).toBe(403)
		const stranger = listInvites(relay, "ed")
		expect(stranger).toMatchObject({ status: 404 })
		expect(stranger.headers).toEqual({})
	})
})

describe("DELETE /v1/spaces/{id}/invites/{invite_id}", () => {
	test("an admin cancels an invite: deleted, and then 404 not-found", () => {
		const { relay } = spaceWith(...team())
		createInvite(relay, "ana", { invite_id: ID_A, role: "writer", expires_at: NOW + DAY })
		expect(cancelInvite(relay, "ben", ID_A)).toMatchObject({ status: 200, body: { deleted: true } })
		expect(cancelInvite(relay, "ana", ID_A)).toMatchObject({
			status: 404,
			body: { error: "not-found" },
		})
		expect(listInvites(relay, "ana").body).toEqual({ invites: [] })
	})

	test("a writer is 403 forbidden to cancel an invite, and the invite stays", () => {
		const { relay } = spaceWith(...team())
		createInvite(relay, "ana", { invite_id: ID_A, role: "writer", expires_at: NOW + DAY })
		expect(cancelInvite(relay, "cy", ID_A).status).toBe(403)
		expect(listInvites(relay, "ana").body).toMatchObject({ invites: [{ invite_id: ID_A }] })
	})
})
