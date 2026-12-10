import { describe, expect, it } from "bun:test"
import { parseEmergencyEmailRequest } from "./emergency-email-request"

const request = {
	kind: "emergency-request",
	owner_id: "owner-1",
	requester_id: "requester-1",
	wait_days: 7,
	release_at: 1_800_000_000_000,
}

const kit = {
	kind: "kit-used",
	owner_id: "owner-1",
	holder_id: "holder-1",
	kit_name: "Emergency kit",
	used_at: 1_800_000_000_000,
}

describe("parseEmergencyEmailRequest", () => {
	it("accepts the emergency request with its camel-cased fields", () => {
		expect(parseEmergencyEmailRequest(request)).toEqual({
			ok: true,
			request: {
				kind: "emergency-request",
				ownerId: "owner-1",
				requesterId: "requester-1",
				waitDays: 7,
				releaseAt: 1_800_000_000_000,
			},
		})
	})

	it("accepts the kit-used email", () => {
		expect(parseEmergencyEmailRequest(kit)).toEqual({
			ok: true,
			request: {
				kind: "kit-used",
				ownerId: "owner-1",
				holderId: "holder-1",
				kitName: "Emergency kit",
				usedAt: 1_800_000_000_000,
			},
		})
	})

	it("refuses a body that is not an object", () => {
		for (const body of [null, [], "text", 3, true]) {
			expect(parseEmergencyEmailRequest(body)).toEqual({ ok: false, error: "invalid_body" })
		}
	})

	it("refuses an unknown kind", () => {
		expect(parseEmergencyEmailRequest({ ...request, kind: "marketing" })).toEqual({
			ok: false,
			error: "unknown_kind",
		})
		expect(parseEmergencyEmailRequest({})).toEqual({ ok: false, error: "unknown_kind" })
	})

	it("refuses a field the wire format does not name", () => {
		expect(parseEmergencyEmailRequest({ ...request, extra: 1 })).toEqual({
			ok: false,
			error: "unknown_field",
		})
		expect(parseEmergencyEmailRequest({ ...kit, email: "a@example.test" })).toEqual({
			ok: false,
			error: "unknown_field",
		})
	})

	it("refuses an empty or blank account id", () => {
		expect(parseEmergencyEmailRequest({ ...request, owner_id: "" })).toEqual({
			ok: false,
			error: "invalid_owner_id",
		})
		expect(parseEmergencyEmailRequest({ ...request, requester_id: "   " })).toEqual({
			ok: false,
			error: "invalid_requester_id",
		})
		expect(parseEmergencyEmailRequest({ ...kit, holder_id: 7 })).toEqual({
			ok: false,
			error: "invalid_holder_id",
		})
	})

	it("accepts a waiting period of 1 to 30 whole days and refuses the rest", () => {
		for (const waitDays of [1, 30]) {
			expect(parseEmergencyEmailRequest({ ...request, wait_days: waitDays }).ok).toBe(true)
		}
		for (const waitDays of [0, 31, 1.5, -1, Number.NaN, "7", null]) {
			expect(parseEmergencyEmailRequest({ ...request, wait_days: waitDays })).toEqual({
				ok: false,
				error: "invalid_wait_days",
			})
		}
	})

	it("refuses a release or use time that is not a positive integer millisecond", () => {
		for (const releaseAt of [0, -5, 1.5, Number.POSITIVE_INFINITY, Number.NaN, "1800", 9e15]) {
			expect(parseEmergencyEmailRequest({ ...request, release_at: releaseAt })).toEqual({
				ok: false,
				error: "invalid_release_at",
			})
		}
		for (const usedAt of [0, 2.5, Number.POSITIVE_INFINITY, "now"]) {
			expect(parseEmergencyEmailRequest({ ...kit, used_at: usedAt })).toEqual({
				ok: false,
				error: "invalid_used_at",
			})
		}
	})

	it("accepts a kit name of up to 64 code points, counting an emoji as one", () => {
		expect(parseEmergencyEmailRequest({ ...kit, kit_name: "a".repeat(64) }).ok).toBe(true)
		expect(parseEmergencyEmailRequest({ ...kit, kit_name: "🔑".repeat(64) }).ok).toBe(true)
		expect(parseEmergencyEmailRequest({ ...kit, kit_name: "🔑".repeat(65) })).toEqual({
			ok: false,
			error: "invalid_kit_name",
		})
	})

	it("refuses an empty or blank kit name", () => {
		for (const kitName of ["", "   ", 12]) {
			expect(parseEmergencyEmailRequest({ ...kit, kit_name: kitName })).toEqual({
				ok: false,
				error: "invalid_kit_name",
			})
		}
	})
})
