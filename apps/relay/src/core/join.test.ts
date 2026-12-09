import { describe, expect, test } from "bun:test"
import { toBase64url, validateInvitesResponse } from "@trajectonomics/sync-core"
import {
	add,
	append,
	buildLog,
	clearRequest,
	createInvite,
	fixed,
	joinAs,
	joinBody,
	joinStatus,
	last,
	listInvites,
	NOW,
	person,
	type Relay,
	SPACE_ID,
	spaceWith,
	team,
} from "./test-support"

const DAY = 86_400_000
const ID_A = "a1".repeat(16)
const ID_B = "b2".repeat(16)
const ID_C = "c3".repeat(16)
const GENERATION = /^[0-9a-f]{32}$/

/** The owner registers an invite for `role`, expiring in a day. */
const openInvite = (relay: Relay, inviteId: string, role = "writer") =>
	createInvite(relay, "ana", { invite_id: inviteId, role, expires_at: NOW + DAY })

describe("the join request", () => {
	test("a stranger's request on a live invite is stored: pending, with no generation", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		const reply = joinAs(relay, "ed", ID_A)
		expect(reply).toMatchObject({ status: 200, body: { status: "pending" } })
		expect(reply.headers).toEqual({})
		expect(relay.storage.space(SPACE_ID).invite(ID_A)?.request).toEqual({
			...joinBody("ed"),
			received_at: NOW,
		})
	})

	test("the requester reads pending, and any other account reads 404", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		joinAs(relay, "ed", ID_A)
		expect(joinStatus(relay, "ed", ID_A)).toMatchObject({
			status: 200,
			body: { status: "pending" },
		})
		const other = joinStatus(relay, "fay", ID_A)
		expect(other).toMatchObject({ status: 404, body: { error: "not-found" } })
		expect(other.headers).toEqual({})
	})

	test("the same caller sending the same body again is answered as the first was, and nothing changes", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		joinAs(relay, "ed", ID_A)
		relay.clock.now = NOW + 10
		expect(joinAs(relay, "ed", ID_A)).toMatchObject({ status: 200, body: { status: "pending" } })
		expect(relay.storage.space(SPACE_ID).invite(ID_A)?.request?.received_at).toBe(NOW)
	})

	test("a second request on an invite is 409 invite-used, from another account or with another body", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		joinAs(relay, "ed", ID_A)
		expect(joinAs(relay, "fay", ID_A)).toMatchObject({
			status: 409,
			body: { error: "invite-used" },
		})
		const otherBody = { ...joinBody("ed"), mac: toBase64url(fixed("another mac", 32)) }
		expect(joinAs(relay, "ed", ID_A, otherBody)).toMatchObject({
			status: 409,
			body: { error: "invite-used" },
		})
	})

	test("a body for another account is 403 forbidden", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		expect(joinAs(relay, "ed", ID_A, joinBody("fay"))).toMatchObject({
			status: 403,
			body: { error: "forbidden" },
		})
	})

	test("a body sync-core refuses is 400 bad-request", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		expect(joinAs(relay, "ed", ID_A, { account_id: "acc-ed" })).toMatchObject({
			status: 400,
			body: { error: "bad-request" },
		})
	})

	test("an unknown or expired invite is 404 for a stranger, even with a valid body", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_C)
		const unknown = joinAs(relay, "ed", ID_B)
		expect(unknown).toMatchObject({ status: 404, body: { error: "not-found" } })
		expect(unknown.headers).toEqual({})
		relay.clock.now = NOW + DAY
		expect(joinAs(relay, "ed", ID_C)).toMatchObject({
			status: 404,
			body: { error: "not-found" },
		})
	})

	test("a lapsed or deleted space answers a stranger's request with 404", () => {
		const lapsed = spaceWith(...team())
		openInvite(lapsed.relay, ID_A)
		lapsed.relay.storage.space(SPACE_ID).deleteSpace({ kind: "lapsed", at: NOW })
		expect(joinAs(lapsed.relay, "ed", ID_A)).toMatchObject({ status: 404 })
		const deleted = spaceWith(...team())
		openInvite(deleted.relay, ID_A)
		deleted.relay.storage.space(SPACE_ID).deleteSpace({ kind: "deleted", at: NOW, notice: null })
		expect(joinAs(deleted.relay, "ed", ID_A)).toMatchObject({ status: 404 })
	})

	test("a member at the head is 409 already-member, with the generation", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		const reply = joinAs(relay, "ben", ID_A)
		expect(reply).toMatchObject({ status: 409, body: { error: "already-member" } })
		expect(reply.headers["Sync-Generation"]).toMatch(GENERATION)
	})

	test("the requester's log read is 404 until an add names it", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		joinAs(relay, "ed", ID_A)
		expect(relay.send(person("ed").id, "GET", `/v1/spaces/${SPACE_ID}/log`)).toMatchObject({
			status: 404,
		})
	})
})

describe("clearing a waiting request", () => {
	test("the admin clears a request: the next one gets in, and the first requester reads 404", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		joinAs(relay, "ed", ID_A)
		expect(clearRequest(relay, "ben", ID_A)).toMatchObject({
			status: 200,
			body: { deleted: true },
		})
		expect(joinStatus(relay, "ed", ID_A)).toMatchObject({ status: 404 })
		expect(joinAs(relay, "fay", ID_A)).toMatchObject({
			status: 200,
			body: { status: "pending" },
		})
		expect(clearRequest(relay, "ana", ID_A)).toMatchObject({ status: 200 })
		expect(clearRequest(relay, "ana", ID_A)).toMatchObject({
			status: 404,
			body: { error: "not-found" },
		})
		expect(listInvites(relay, "ana").body).toMatchObject({
			invites: [{ invite_id: ID_A, request: null }],
		})
	})

	test("a writer is 403 forbidden to clear a request, and the request stays", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		joinAs(relay, "ed", ID_A)
		expect(clearRequest(relay, "cy", ID_A)).toMatchObject({ status: 403 })
		expect(joinStatus(relay, "ed", ID_A)).toMatchObject({ status: 200 })
	})

	test("the owner's list shows a waiting request with its fields and received time, valid by sync-core", () => {
		const { relay } = spaceWith(...team())
		openInvite(relay, ID_A)
		joinAs(relay, "ed", ID_A)
		const reply = listInvites(relay, "ana")
		expect(validateInvitesResponse(reply.body).ok).toBe(true)
		expect(reply.body).toEqual({
			invites: [
				{
					invite_id: ID_A,
					role: "writer",
					expires_at: NOW + DAY,
					created_by: "acc-ana",
					request: { ...joinBody("ed"), received_at: NOW },
				},
			],
		})
	})
})

describe("an add uses up the invite of the account it adds", () => {
	test("the add ends the invite and its request, leaves another invite alone, and the invitee reads the log", () => {
		const { relay, log } = spaceWith(...team())
		openInvite(relay, ID_A)
		openInvite(relay, ID_B, "reader")
		joinAs(relay, "ed", ID_A)
		joinAs(relay, "fay", ID_B)
		const adding = last(buildLog([add("ana", "ed", "writer")], log))
		expect(append(relay, "ana", adding).status).toBe(200)
		expect(joinStatus(relay, "ed", ID_A)).toMatchObject({ status: 404 })
		expect(listInvites(relay, "ana").body).toMatchObject({
			invites: [{ invite_id: ID_B, request: { account_id: "acc-fay" } }],
		})
		expect(joinStatus(relay, "fay", ID_B)).toMatchObject({ status: 200 })
		expect(joinAs(relay, "ed", ID_A)).toMatchObject({ status: 404 })
		const read = relay.send(person("ed").id, "GET", `/v1/spaces/${SPACE_ID}/log`)
		expect(read.status).toBe(200)
		expect(read.headers["Sync-Generation"]).toMatch(GENERATION)
		expect((read.body as { entries: unknown[] }).entries).toHaveLength(log.length + 1)
	})
})
