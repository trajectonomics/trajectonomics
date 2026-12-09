import { describe, expect, test } from "bun:test"
import { maintain } from "./maintain"
import { DEFAULT_CONFIG } from "./request"
import {
	cancelInvite,
	clearRequest,
	createInvite,
	joinAs,
	last,
	NOW,
	noticeOf,
	person,
	SPACE_ID,
	spaceWith,
	team,
} from "./test-support"

const DAY = 86_400_000
const ID_A = "a1".repeat(16)
const ID_B = "b2".repeat(16)

describe("expiry and the space's end", () => {
	test("maintain drops an invite past its expiry, with its request, and keeps the rest", () => {
		const { relay } = spaceWith(...team())
		createInvite(relay, "ana", { invite_id: ID_A, role: "writer", expires_at: NOW + DAY })
		createInvite(relay, "ana", { invite_id: ID_B, role: "reader", expires_at: NOW + 3 * DAY })
		joinAs(relay, "ed", ID_A)
		maintain(relay.storage, NOW + DAY - 1, DEFAULT_CONFIG)
		expect(relay.storage.space(SPACE_ID).invite(ID_A)?.request?.account_id).toBe("acc-ed")
		maintain(relay.storage, NOW + DAY, DEFAULT_CONFIG)
		expect(relay.storage.space(SPACE_ID).invite(ID_A)).toBeUndefined()
		expect(relay.storage.space(SPACE_ID).invite(ID_B)).toBeDefined()
	})

	test("an expired invite that maintain has not dropped yet is 404 to cancel and to clear", () => {
		const { relay } = spaceWith(...team())
		createInvite(relay, "ana", { invite_id: ID_A, role: "writer", expires_at: NOW + DAY })
		joinAs(relay, "ed", ID_A)
		relay.clock.now = NOW + DAY
		expect(clearRequest(relay, "ana", ID_A)).toMatchObject({
			status: 404,
			body: { error: "not-found" },
		})
		expect(cancelInvite(relay, "ana", ID_A)).toMatchObject({
			status: 404,
			body: { error: "not-found" },
		})
		relay.clock.now = NOW + DAY - 1
		expect(clearRequest(relay, "ana", ID_A)).toMatchObject({ status: 200, body: { deleted: true } })
		expect(cancelInvite(relay, "ana", ID_A)).toMatchObject({ status: 200, body: { deleted: true } })
	})

	test("deleting the space drops its invites and their requests, and the log stays", () => {
		const { relay, log } = spaceWith(...team())
		createInvite(relay, "ana", { invite_id: ID_A, role: "writer", expires_at: NOW + DAY })
		joinAs(relay, "ed", ID_A)
		const deleted = relay.send(person("ana").id, "DELETE", `/v1/spaces/${SPACE_ID}`, {
			notice: noticeOf("ana", last(log)),
		})
		expect(deleted.status).toBe(200)
		expect(relay.storage.space(SPACE_ID).invites(NOW)).toEqual([])
		expect(relay.storage.space(SPACE_ID).logEntries(-1, 100)).toHaveLength(log.length)
	})

	test("a lapsed space refuses a new invite with 410 lapsed, as every other owner call does", () => {
		const { relay } = spaceWith(...team())
		relay.storage.space(SPACE_ID).deleteSpace({ kind: "lapsed", at: NOW })
		const body = { invite_id: ID_A, role: "writer", expires_at: NOW + DAY }
		expect(createInvite(relay, "ana", body)).toMatchObject({
			status: 410,
			body: { error: "gone", reason: "lapsed" },
		})
	})
})
