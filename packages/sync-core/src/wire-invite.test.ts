import { describe, expect, test } from "bun:test"
import { validateInviteCreate, validateInvitesResponse, validateJoinStatus } from "./index"

const INVITE_ID = "0123456789abcdef0123456789abcdef"
const listing = {
	invite_id: INVITE_ID,
	role: "writer",
	expires_at: 1_800_000_000_000,
	created_by: "acc-ana",
	request: null,
}

describe("invite wire bodies (ADR 0010, decision 4)", () => {
	test("an invite creation is exactly its id, role and expiry", () => {
		expect(validateInviteCreate({ invite_id: INVITE_ID, role: "writer", expires_at: 1 }).ok).toBe(
			true,
		)
		expect(
			validateInviteCreate({ invite_id: INVITE_ID, role: "owner", expires_at: 1 }),
		).toMatchObject({ ok: false, field: "role" })
		expect(
			validateInviteCreate({ invite_id: INVITE_ID, role: "writer", expires_at: 1, extra: 1 }).ok,
		).toBe(false)
	})

	test("a listing holds at most 20 invites", () => {
		const twenty = Array.from({ length: 20 }, () => listing)
		const twentyOne = Array.from({ length: 21 }, () => listing)
		expect(validateInvitesResponse({ invites: twenty }).ok).toBe(true)
		expect(validateInvitesResponse({ invites: twentyOne })).toMatchObject({
			ok: false,
			code: "too-many-invites",
			field: "invites",
		})
	})

	test("a listing item carries a join request or null, and nothing else", () => {
		expect(validateInvitesResponse({ invites: [listing] }).ok).toBe(true)
		expect(validateInvitesResponse({ invites: [{ ...listing, request: "pending" }] }).ok).toBe(
			false,
		)
	})

	test("a join status is exactly pending", () => {
		expect(validateJoinStatus({ status: "pending" })).toEqual({
			ok: true,
			value: { status: "pending" },
		})
		expect(validateJoinStatus({ status: "accepted" }).ok).toBe(false)
	})
})
